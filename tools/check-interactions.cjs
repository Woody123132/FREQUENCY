// Run with Node 22+, Chrome and puppeteer-core (development dependency only).
// npm install --prefix tools --no-save puppeteer-core
// node tools/check-interactions.cjs [dist]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pipeline } = require('node:stream');
const puppeteer = require('puppeteer-core');

const root = path.resolve(__dirname, '..', process.argv[2] || '.');
const prefix = '/portfolio/frequency/';
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav'
};

function servePage(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (!pathname.startsWith(prefix)) return res.writeHead(404).end();
  const relative = decodeURIComponent(pathname.slice(prefix.length)) || 'index.html';
  const file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep) || relative.split(/[\\/]/).some(s => s.startsWith('.') || s === 'tools')) {
    return res.writeHead(403).end();
  }
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  pipeline(fs.createReadStream(file), res, () => {});
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome',
    '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ];
  const executable = candidates.find(file => file && fs.existsSync(file));
  assert.ok(executable, 'Install Chrome or set CHROME_PATH to its executable');
  return executable;
}

async function checkChoices(page, attr, picture, label) {
  const selector = '[data-' + attr + ']';
  const keys = await page.$$eval(selector, (buttons, name) => buttons.map(b => b.dataset[name]), attr);
  assert.equal(keys.length, 3, 'Expected three ' + attr + ' choices');
  const images = new Set();
  const labels = new Set();
  for (const key of keys) {
    const choice = selector.slice(0, -1) + '="' + key + '"]';
    await page.locator(choice).click();
    await page.waitForFunction(sel => document.querySelector(sel).getAttribute('aria-pressed') === 'true', {}, choice);
    assert.equal(await page.$$eval(selector + '[aria-pressed="true"]', selected => selected.length), 1);
    const src = await page.$eval(picture, async img => {
      await img.decode();
      if (!img.naturalWidth) throw new Error('Empty picture');
      return img.currentSrc;
    });
    images.add(src);
    labels.add(await page.$eval(label, el => el.textContent.trim()));
  }
  assert.equal(images.size, keys.length, 'Each ' + attr + ' must show a different image');
  assert.equal(labels.size, keys.length, 'Each ' + attr + ' must describe the selection');
}

async function checkProduct(page) {
  await checkChoices(page, 'material', '#material-image', '#material-info');
  await checkChoices(page, 'finish', '#finish-image', '#finish-name');
  console.log('PASS three material close-ups and three product finishes');

  const finish = await page.$eval('#finish-name', el => el.textContent.trim());
  for (const launcher of ['#finishes [data-order]', '#preorder [data-order]']) {
    await page.locator(launcher).click();
    await page.waitForSelector('#order[open]', { visible: true });
    assert.ok((await page.$eval('.order-finish', el => el.textContent)).includes(finish), 'Dialog finish must match the selected product');
    if (launcher.startsWith('#preorder')) {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fq-test-download-'));
      const context = page.browserContext();
      const colour = await page.$eval('[data-finish][aria-pressed=true]', el => el.dataset.finish);
      const output = path.join(directory, 'FREQUENCY-F01-' + colour + '.png');
      try {
        await context.setDownloadBehavior({ policy: 'allow', downloadPath: directory });
        await page.locator('#confirm-order').click();
        await page.waitForFunction(() => document.querySelector('.order-status').textContent.includes('PNG'));
        for (let i = 0; i < 50 && !fs.existsSync(output); i++) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.ok(fs.existsSync(output), 'Expected a PNG download for the selected finish');
        const bytes = fs.readFileSync(output);
        assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
        assert.ok(bytes.readUInt32BE(16) >= 500 && bytes.readUInt32BE(20) >= 500);
      } finally {
        await context.setDownloadBehavior({ policy: 'default' });
        for (const file of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, file));
        fs.rmdirSync(directory);
      }
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('#order[open]', { hidden: true });
    assert.ok(await page.$eval(launcher, el => el === document.activeElement), 'Return focus to the launcher');
  }
  console.log('PASS both demo order buttons, selected finish, confirmation, Escape and focus return');
}

async function checkSmallScreen(page, url) {
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.menu-key').click();
  await page.waitForSelector('.menu-key[aria-expanded="true"]');
  await page.locator('#navigation a[href="#engineering"]').click();
  await page.waitForFunction(() => location.hash === '#engineering' && document.querySelector('.menu-key').getAttribute('aria-expanded') === 'false');
  console.log('PASS phone menu and navigation');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('h1')).visibility !== 'hidden');
  const stationary = await page.evaluate(() => ({
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
    titleVisible: document.querySelector('h1').checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    loops: document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).length
  }));
  assert.deepEqual(stationary, { reduced: true, overflow: false, titleVisible: true, loops: 0 });
  console.log('PASS mobile width and reduced-motion state');
  await page.waitForSelector('.fq-turn', {visible:true,timeout:15000});
  const canvas = await page.$('.fq-model-canvas');
  const original = Buffer.from(await canvas.screenshot());
  await page.tap('[data-view-direction="0,-1"]');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(!original.equals(Buffer.from(await canvas.screenshot())));
  await page.tap('.fq-model-mode');
  await page.waitForSelector('.fq-model-mode[aria-expanded="true"]');
  await page.tap('.fq-model-mode');
  await page.waitForSelector('.fq-model-mode[aria-expanded="false"]');
  await page.tap('[name="fq-layer"][value="board"]');
  await page.waitForSelector('.fq-model-mode[aria-expanded="true"]');
  await page.waitForSelector('.fq-explosion[aria-label*="Плата"]');
  await page.tap('.fq-model-mode');
  await page.waitForSelector('.fq-model-mode[aria-expanded="false"]');
  if (process.env.FQ_TEST_MOBILE_MODEL) {
    await page.$eval('#engineering', el => el.scrollIntoView({block:'start',behavior:'instant'}));
    await page.screenshot({path:process.env.FQ_TEST_MOBILE_MODEL});
  }
  console.log('PASS touchscreen tilt and manual disassembly with reduced motion');
}

async function checkModelOrbit(page) {
  await page.$eval('#engineering', section => section.scrollIntoView({block:'start',behavior:'instant'}));
  await page.waitForSelector('.fq-explosion.is-rendered', {timeout:15000});
  const canvas = await page.$('.fq-model-canvas');
  assert.ok(await canvas.evaluate(el => el.getContext('webgl2') !== null));
  // Isolate model pixels from the backdrop and the sticky header during scroll comparisons.
  const backdrop = await page.addStyleTag({content:`
    .fq-explosion { background: #e2ebf5; z-index: 1 }
    .fq-explosion::after { display: none }
    .site-header { visibility: hidden }
  `});
  const settled = () => new Promise(resolve => setTimeout(resolve,950));
  const shot = async () => Buffer.from(await canvas.screenshot());
  await settled();
  const initialScroll = await page.evaluate(() => scrollY);
  const original = await shot();
  if (process.env.FQ_TEST_CAPTURE) await page.screenshot({path:process.env.FQ_TEST_CAPTURE});
  const stage = await canvas.boundingBox();
  assert.ok(stage.height > 300 && stage.y >= 0);
  const x = stage.x + stage.width * .5;
  const y = stage.y + stage.height * .45;
  async function drag(dx,dy) {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:10});
    await page.mouse.up();
    await settled();
    return shot();
  }
  await page.mouse.move(x+90,y+70,{steps:6});
  await settled();
  assert.ok(original.equals(await shot()), 'Hover alone should leave the model unchanged');
  const horizontal = await drag(128,0);
  assert.ok(!horizontal.equals(original), 'Horizontal drag should orbit the model');
  const vertical = await drag(0,104);
  assert.ok(!vertical.equals(horizontal), 'Vertical drag should tilt the model');
  if (process.env.FQ_TEST_ORBIT) await page.screenshot({path:process.env.FQ_TEST_ORBIT});
  const sectionBefore = await page.$eval('#engineering', el => el.getBoundingClientRect().top);
  await page.evaluate(() => scrollBy({top:45,behavior:'instant'}));
  await settled();
  const sectionAfter = await page.$eval('#engineering', el => el.getBoundingClientRect().top);
  assert.ok(sectionAfter < sectionBefore - 35, 'The section should scroll normally');
  assert.ok(vertical.equals(await shot()), 'Scrolling should not turn or disassemble the model');
  await page.locator('[data-view-reset]').click();
  await page.waitForSelector('[data-view-reset][aria-disabled="true"]');
  await page.evaluate(top => scrollTo({top,behavior:'instant'}),initialScroll);
  await settled();
  assert.ok(original.equals(await shot()), 'Reset should restore the initial 3D orientation');
  assert.equal(await page.$('#engineering.has-explosion'),null);
  if (process.env.FQ_TEST_FRONT_MODEL) {
    for (let turn = 0; turn < 3; turn++) {
      await page.locator('[data-view-direction="1,0"]').click();
    }
    await settled();
    await canvas.screenshot({path:process.env.FQ_TEST_FRONT_MODEL});
    await page.locator('[data-view-reset]').click();
    await page.waitForSelector('[data-view-reset][aria-disabled="true"]');
  }
  const closer = '[data-view-zoom="1"]';
  await page.locator(closer).click();
  await page.locator(closer).click();
  await page.waitForSelector(closer + '[aria-disabled="true"]');
  await settled();
  assert.ok(!original.equals(await shot()), 'Zoom buttons should change the view');
  await page.locator('[data-view-reset]').click();
  await page.waitForSelector('[data-view-reset][aria-disabled="true"]');
  await page.locator('.fq-model-mode').click();
  await page.waitForSelector('.fq-model-mode[aria-expanded="true"]');
  await settled();
  assert.ok(!original.equals(await shot()), 'The disassembly button should reveal the layers');
  if (process.env.FQ_TEST_EXPLOSION) await page.screenshot({path:process.env.FQ_TEST_EXPLOSION});
  await page.evaluate(() => scrollBy({top:35,behavior:'instant'}));
  await page.waitForSelector('.fq-model-mode[aria-expanded="true"]');
  await page.locator('.fq-model-mode').click();
  await page.waitForSelector('.fq-model-mode[aria-expanded="false"]');
  await backdrop.evaluate(style => style.remove());
  console.log('PASS free orbit, reset, bounded zoom and manual disassembly independent of scroll');
}

async function checkScrollStory(page, url, size) {
  await page.goto(url, {waitUntil:'load'});
  assert.equal(await page.$('#audio, a[href="#audio"], .hero__lead'), null);
  assert.equal(await page.$('button:not(.glass-button)'), null);
  const model = await page.waitForSelector('#f01-story.has-story-model .story-model', {visible:true});
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.story-model')).opacity) > .99);
  const {width, height} = page.viewport();
  const introScroll = Math.round(height * .18);
  const openingTop = await model.evaluate(canvas => canvas.getBoundingClientRect().top);
  assert.ok(openingTop < 100 && await page.evaluate(() => scrollY) === 0, '3D model must render on the opening screen');
  if (process.env.FQ_TEST_STORY) {
    await page.screenshot({path:path.join(process.env.FQ_TEST_STORY, 'frequency-opening-' + size + '.png')});
  }
  await page.mouse.move(20, 200);
  await page.mouse.wheel({deltaY:introScroll});
  await page.waitForFunction(() => {
    const hero = document.querySelector('.hero-copy');
    const opacity = Number(getComputedStyle(hero).opacity);
    return scrollY > 0 && opacity > .18 && opacity < .91;
  });
  assert.ok(await model.evaluate((canvas, top) =>
    canvas === document.querySelector('.story-model') &&
    Math.abs(canvas.getBoundingClientRect().top - top) <= 2, openingTop), 'Scrolling from the hero must keep one pinned canvas');
  if (process.env.FQ_TEST_STORY) {
    await page.screenshot({path:path.join(process.env.FQ_TEST_STORY, 'frequency-handoff-' + size + '.png')});
  }
  await page.mouse.wheel({deltaY:-introScroll});
  await page.waitForFunction(() => scrollY === 0 && Number(getComputedStyle(document.querySelector('.hero-copy')).opacity) === 1);
  await page.locator('.hero-actions .btn').click();
  await page.waitForFunction(() => location.hash === '#overview' &&
    Number(getComputedStyle(document.querySelector('.story-copy')).opacity) > .99);
  const shots = [];
  for (const [index, chapter] of ['form', 'mount', 'driver', 'form'].entries()) {
    const selector = '.story-nav a[href="#f01-' + chapter + '"]';
    await page.locator(selector).click();
    await page.waitForFunction(sel => {
      const link = document.querySelector(sel);
      const index = [...link.parentElement.children].indexOf(link);
      const copy = document.querySelectorAll('.story-copy')[index];
      return location.hash === link.hash && link.matches('[aria-current="step"]') &&
        Number(getComputedStyle(copy).opacity) > .99;
    }, {}, selector);
    await page.waitForFunction(() => {
      const overview = document.querySelector('#f01-story');
      const stage = overview.querySelector('.story-stage');
      const progress = Number(stage.style.getPropertyValue('--story-progress'));
      const anchor = [...overview.querySelectorAll('.story-nav a')].findIndex(link => link.hasAttribute('aria-current'));
      return Math.abs(progress - (anchor + 1) / 3) < .003;
    });
    const geometry = await page.$eval('.story-copy.is-current', copy => {
      const bounds = copy.getBoundingClientRect();
      const stage = copy.closest('.story-stage').getBoundingClientRect();
      return {
        copyFits: bounds.top >= stage.top && bounds.bottom <= innerHeight,
        noOverflow: document.documentElement.scrollWidth <= innerWidth + 1
      };
    });
    assert.deepEqual(geometry, {copyFits:true, noOverflow:true});
    shots.push(await page.screenshot({encoding:'base64'}));
    if (process.env.FQ_TEST_STORY && index < 3) {
      await page.screenshot({path:path.join(process.env.FQ_TEST_STORY, 'frequency-' + chapter + '-' + size + '.png')});
    }
  }
  const [chapterChange, zoomChange, returnChange] = await page.evaluate(async ({images, width, height}) => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', {willReadFrequently:true});
    const pixels = await Promise.all(images.map(async source => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + source;
      await img.decode();
      canvas.width = img.width;
      canvas.height = img.height;
      context.drawImage(img, 0, 0);
      const ratio = img.width / width;
      return context.getImageData(
        Math.floor(width * ratio * .53), Math.floor(height * ratio * .14),
        Math.floor(width * ratio * .44), Math.floor(height * ratio * .43)
      ).data;
    }));
    function difference(left, right) {
      let changed = 0;
      for (let i = 0; i < left.length; i += 4) {
        if (Math.abs(left[i] - right[i]) > 15) changed++;
      }
      return changed / (left.length / 4);
    }
    return [difference(pixels[0], pixels[1]), difference(pixels[1], pixels[2]), difference(pixels[0], pixels[3])];
  }, {images:shots, width, height});
  assert.ok(chapterChange > .05 && zoomChange > .05, 'Each chapter should have a distinct product view: ' + [chapterChange, zoomChange]);
  assert.ok(returnChange < .03, 'Returning to the first chapter should restore its composition: ' + returnChange);
  await page.mouse.move(20, 200);
  await page.mouse.wheel({deltaY:170});
  await page.waitForFunction(() => {
    const stage = document.querySelector('.story-stage');
    const progress = Number(stage.style.getPropertyValue('--story-progress'));
    const opacity = Number(getComputedStyle(stage.querySelector('.story-copy')).opacity);
    return progress > .39 && progress < .52 && opacity > 0 && opacity < 1;
  });
  console.log('PASS scroll scrub, chapter navigation and reversible scene at ' + size);
}

async function checkViewports(page, url) {
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [820, 1180], [1024, 768], [1440, 900]]) {
    await page.setViewport({width, height});
    await page.goto(url, {waitUntil: 'load'});
    await page.evaluate(() => document.fonts.ready);
    const dimensions = await page.evaluate(() => {
      const bounds = selector => document.querySelector(selector).getBoundingClientRect();
      const cta = bounds('.hero-actions .btn');
      const navCta = bounds('.nav-cta');
      const action = bounds('#preorder [data-order]');
      const credits = bounds('.final-legal');
      return {
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        firstActionVisible: cta.top >= 0 && cta.bottom <= innerHeight,
        navigationFits: navCta.left >= bounds('.site-header .brand').right && navCta.right <= innerWidth,
        footerFits: action.bottom <= credits.top
      };
    });
    assert.deepEqual(dimensions, {overflow:false, firstActionVisible:true, navigationFits:true, footerFits:true}, 'Layout at ' + width + 'px');
  }
  console.log('PASS page width, hero CTA, navigation and footer at 320, 390, 768, 820, 1024 and 1440px');
}

async function checkClosingScene(page) {
  const title = await page.$('#final-title');
  for (const fraction of [.8, .55, .4]) {
    const readable = await title.evaluate(async (element, position) => {
      const top = element.getBoundingClientRect().top + scrollY;
      scrollTo({top:top - innerHeight * position, behavior:'instant'});
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = element.getBoundingClientRect();
      const onScreen = rect.bottom > 0 && rect.top < innerHeight;
      let opacity = 1;
      for (let node = element; node; node = node.parentElement) {
        opacity *= Number(getComputedStyle(node).opacity);
      }
      return onScreen && opacity >= .99;
    }, fraction);
    assert.ok(readable, 'Closing title and punctuation must stay legible throughout the photo reveal');
  }
  console.log('PASS closing title stays readable during the product photo transition');
}

async function checkEngineering(page) {
  await page.focus('.fq-model-mode');
  await page.keyboard.press('Tab');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const keyboardTarget = await page.evaluate(() => {
    const active = document.activeElement;
    const rect = active.getBoundingClientRect();
    return {element: active.outerHTML.slice(0, 130), top: rect.top, bottom:rect.bottom, height:innerHeight,
      visible: active.matches('[name="fq-layer"]:focus-visible') && rect.top >= 0 && rect.bottom <= innerHeight};
  });
  assert.ok(keyboardTarget.visible, 'Tab from the model controls should reveal the part selector: ' + JSON.stringify(keyboardTarget));
  await page.keyboard.press('ArrowRight');
  await page.waitForSelector('.fq-explosion[data-component="driver"]');
  await page.keyboard.press('ArrowLeft');
  await page.waitForSelector('.fq-explosion[data-component="pad"]');
  console.log('PASS visible keyboard focus and arrow keys in the part selector');
  const firstDescription = await page.$eval('#fq-layer-detail', el => el.textContent);
  const layers = await page.$$eval('[name="fq-layer"]', inputs => inputs.map(input => input.value));
  assert.ok(layers.length > 1, 'Multiple headphone parts must be available');
  const stage = await page.$('.fq-explosion');
  const shown = [];
  await page.locator('.fq-model-mode').click();
  await page.waitForSelector('.fq-model-mode[aria-expanded="false"]');
  await new Promise(resolve => setTimeout(resolve,950));
  const assembled = Buffer.from(await stage.screenshot());
  for (const layer of layers) {
    const option = '[name="fq-layer"][value="' + layer + '"]';
    const name = await page.$eval(option, input => input.nextElementSibling.textContent);
    await page.locator(option).click();
    await page.waitForFunction(value => document.querySelector('.fq-explosion').dataset.component === value, {}, layer)
      .catch(async error => {
        const diagnostics = await page.$eval(option, el => {
          const r = el.getBoundingClientRect();
          const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return {x:r.x,y:r.y,w:r.width,h:r.height,scrollY,hit:target?.outerHTML.slice(0,200),checked:el.checked};
        });
        throw new Error('Part did not respond: ' + layer + ' ' + JSON.stringify(diagnostics), {cause:error});
      });
    await page.waitForSelector('.fq-model-mode[aria-expanded="true"]');
    await page.waitForFunction(value => document.querySelector('.fq-explosion').getAttribute('aria-label').includes(value), {}, name);
    await new Promise(resolve => setTimeout(resolve,950));
    const frame = Buffer.from(await stage.screenshot());
    assert.ok(!frame.equals(assembled) && shown.every(previous => !frame.equals(previous)), 'The 3D view should open and highlight ' + layer);
    shown.push(frame);
    if (process.env.FQ_TEST_PARTS) {
      await stage.screenshot({path:path.join(process.env.FQ_TEST_PARTS,'frequency-component-' + layer + '.png')});
    }
    if (layer !== layers[0]) {
      assert.notEqual(await page.$eval('#fq-layer-detail', el => el.textContent), firstDescription);
    }
  }
  console.log('PASS every component opens the cup and highlights its 3D part');

}

async function main() {
  assert.ok(fs.existsSync(path.join(root, 'index.html')), 'Missing site index.html');
  const srv = http.createServer(servePage);
  await new Promise((ok, fail) => srv.once('error', fail).listen(0, '127.0.0.1', ok));
  const url = 'http://127.0.0.1:' + srv.address().port + prefix;
  const errors = [];
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: findChrome(), headless: true,
      args: ['--disable-background-networking', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const page = await browser.newPage();
    page.setDefaultTimeout(7500);
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => {
      if (r.url().startsWith(new URL(url).origin + '/') && r.status() >= 400) {
        errors.push(r.status() + ' ' + new URL(r.url()).pathname);
      }
    });
    await page.setViewport({ width: 1440, height: 900 });
    await checkScrollStory(page, url, 'desktop');
    await checkModelOrbit(page);
    await checkClosingScene(page);
    await checkProduct(page);
    await checkEngineering(page);
    const mobile = await browser.newPage();
    try {
      mobile.setDefaultTimeout(7500);
      mobile.on('pageerror', e => errors.push(e.message));
      await mobile.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
      await checkScrollStory(mobile, url, 'mobile');
      await checkSmallScreen(mobile, url);
    } finally { await mobile.close(); }
    await checkViewports(page, url);
    const fallback = await browser.newPage();
    try {
      await fallback.evaluateOnNewDocument(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(type,...options) {
          return type === 'webgl2' ? null : getContext.call(this,type,...options);
        };
      });
      await fallback.goto(url + '#engineering',{waitUntil:'networkidle0'});
      const poster = await fallback.$eval('.fq-model-poster', async img => {
        await img.decode();
        return {width:img.naturalWidth, visible: getComputedStyle(img).opacity === '1'};
      });
      assert.ok(poster.width && poster.visible);
      assert.equal(await fallback.$('.fq-explosion.is-rendered'),null);
      await fallback.goto(url + '#f01-mount', {waitUntil:'networkidle0'});
      assert.equal(await fallback.$('#f01-story.has-story-model'),null);
      await fallback.waitForFunction(() => Number(getComputedStyle(document.querySelector('.story-still--mount')).opacity) > .9);
      assert.ok(await fallback.$eval('.story-still--mount img', img =>
        img.naturalWidth > 0 && Number(getComputedStyle(img.parentElement).opacity) > .9));
      console.log('PASS photo fallback when WebGL context is unavailable');
      await fallback.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
      await fallback.waitForSelector('#f01-story.is-scroll-story', {hidden:true});
      await fallback.goto(url + '?motion=reduced#overview', {waitUntil:'load'});
      assert.equal(await fallback.$('#f01-story.is-scroll-story'),null);
      assert.equal(await fallback.$$eval('.story-chapter', chapters =>
        chapters.filter(chapter => chapter.offsetHeight > 0).length), 3);
      console.log('PASS all overview chapters available with reduced motion');
    } finally { await fallback.close(); }
    assert.deepEqual(errors, [], 'Browser emitted JS errors or local resources failed');
    console.log('PASS product interactions and nested project URL');
  } finally {
    try { await browser?.close(); }
    finally { await new Promise(resolve => srv.close(resolve)); }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

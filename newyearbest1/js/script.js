'use strict';
console.clear();

const IS_MOBILE = window.innerWidth <= 640;
const IS_DESKTOP = window.innerWidth > 800;
const IS_HEADER = IS_DESKTOP && window.innerHeight < 300;
// 微信内置浏览器 / 手机端：默认用“正常”画质并降低粒子上限，保证在微信里也流畅
const UA_STRING = navigator.userAgent || '';
const IS_WECHAT = /MicroMessenger/i.test(UA_STRING);
const IS_TOUCH_DEVICE = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0)
    || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const IS_LITE_DEVICE = IS_WECHAT || IS_TOUCH_DEVICE || IS_MOBILE;
const IS_HIGH_END_DEVICE = (() => {
    if (IS_LITE_DEVICE) { return false; }
    const hwConcurrency = navigator.hardwareConcurrency;
    return !!hwConcurrency && hwConcurrency >= 8;
})();
const MAX_WIDTH = 7680;
const MAX_HEIGHT = 4320;
const GRAVITY = 0.9;
let simSpeed = 1;

// ================= 性能优化配置 =================
const LAUNCH_COOLDOWN = 150;      // 两次点击发射的冷却时间（毫秒）
const MAX_PARTICLES = IS_LITE_DEVICE ? 5000 : 8000;  // 屏幕上的总粒子上限（超过则暂停响应发射）
// 独立的硬上限：此前只在下一次点击时检查总数，粒子在空中继续炸出的火花不受限制，
// 实测高频点击时火花峰值可达 1 万以上（星星 1400 + 火花 1.1 万）。现在在 add() 入口直接熔断：
const MAX_STARS = IS_LITE_DEVICE ? 2500 : 4500;      // 星星粒子上限
const MAX_SPARKS = IS_LITE_DEVICE ? 2200 : 4000;     // 火花粒子上限（微信/手机再降一档）
// ================================================

function getDefaultScaleFactor() {
    if (IS_MOBILE) return 0.9;
    if (IS_HEADER) return 0.75;
    return 1;
}

let stageW, stageH;
let quality = 1, isLowQuality = false, isNormalQuality = true, isHighQuality = false;
const QUALITY_LOW = 1, QUALITY_NORMAL = 2, QUALITY_HIGH = 3;
const SKY_LIGHT_NONE = 0, SKY_LIGHT_DIM = 1, SKY_LIGHT_NORMAL = 2;

const COLOR = {
    Red: '#ff0043', Green: '#14fc56', Blue: '#1e7fff',
    Purple: '#e60aff', Gold: '#ffbf36', White: '#ffffff'
};
const INVISIBLE = '_INVISIBLE_';
const PI_2 = Math.PI * 2;
const PI_HALF = Math.PI * 0.5;

const trailsStage = new Stage('trails-canvas');
const mainStage = new Stage('main-canvas');
const stages = [trailsStage, mainStage];

function fullscreenEnabled() { return fscreen.fullscreenEnabled; }
function isFullscreen() { return !!fscreen.fullscreenElement; }
function toggleFullscreen() {
    if (fullscreenEnabled()) {
        if (isFullscreen()) { fscreen.exitFullscreen(); } 
        else { fscreen.requestFullscreen(document.documentElement); }
    }
}
fscreen.addEventListener('fullscreenchange', () => {
    store.setState({ fullscreen: isFullscreen() });
});

const store = {
    _listeners: new Set(),
    _dispatch(prevState) { this._listeners.forEach(listener => listener(this.state, prevState)) },
    state: {
        paused: true, soundEnabled: true, menuOpen: false, openHelpTopic: null, fullscreen: isFullscreen(),
        config: {
            quality: String(IS_HIGH_END_DEVICE ? QUALITY_HIGH : QUALITY_NORMAL),
            shell: 'Random',
            size: IS_DESKTOP ? '3' : IS_HEADER ? '1.2' : '2',
            autoLaunch: false, finale: false, skyLighting: SKY_LIGHT_NORMAL + '',
            hideControls: IS_HEADER, longExposure: false, scaleFactor: getDefaultScaleFactor()
        }
    },
    setState(nextState) {
        const prevState = this.state;
        this.state = Object.assign({}, this.state, nextState);
        this._dispatch(prevState);
        this.persist();
    },
    subscribe(listener) { this._listeners.add(listener); return () => this._listeners.remove(listener); },
    load() {
        const serializedData = localStorage.getItem('cm_fireworks_data');
        if (serializedData) {
            const { schemaVersion, data } = JSON.parse(serializedData);
            const config = this.state.config;
            if (schemaVersion === '1.2') {
                config.quality = data.quality; config.size = data.size;
                config.skyLighting = data.skyLighting; config.scaleFactor = data.scaleFactor;
            }
        }
    },
    persist() {
        const config = this.state.config;
        localStorage.setItem('cm_fireworks_data', JSON.stringify({
            schemaVersion: '1.2',
            data: { quality: config.quality, size: config.size, skyLighting: config.skyLighting, scaleFactor: config.scaleFactor }
        }));
    }
};

if (!IS_HEADER) { store.load(); }

function togglePause(toggle) {
    const paused = store.state.paused;
    let newValue = typeof toggle === 'boolean' ? toggle : !paused;
    if (paused !== newValue) { store.setState({ paused: newValue }); }
}
function toggleSound(toggle) {
    if (typeof toggle === 'boolean') { store.setState({ soundEnabled: toggle }); } 
    else { store.setState({ soundEnabled: !store.state.soundEnabled }); }
}
function toggleMenu(toggle) {
    if (typeof toggle === 'boolean') { store.setState({ menuOpen: toggle }); } 
    else { store.setState({ menuOpen: !store.state.menuOpen }); }
}
function updateConfig(nextConfig) {
    nextConfig = nextConfig || getConfigFromDOM();
    store.setState({ config: Object.assign({}, store.state.config, nextConfig) });
    configDidUpdate();
}

function configDidUpdate() {
    const config = store.state.config;
    quality = qualitySelector();
    isLowQuality = quality === QUALITY_LOW;
    isNormalQuality = quality === QUALITY_NORMAL;
    isHighQuality = quality === QUALITY_HIGH;
    if (skyLightingSelector() === SKY_LIGHT_NONE) { appNodes.canvasContainer.style.backgroundColor = '#000'; }
    Spark.drawWidth = quality === QUALITY_HIGH ? 0.75 : 1;
}

const isRunning = (state = store.state) => !state.paused && !state.menuOpen;
const soundEnabledSelector = (state = store.state) => state.soundEnabled;
const canPlaySoundSelector = (state = store.state) => isRunning(state) && soundEnabledSelector(state);
const qualitySelector = () => +store.state.config.quality;
const shellNameSelector = () => store.state.config.shell;
const shellSizeSelector = () => +store.state.config.size;
const finaleSelector = () => store.state.config.finale;
const skyLightingSelector = () => +store.state.config.skyLighting;
const scaleFactorSelector = () => store.state.config.scaleFactor;

const helpContent = {
    shellType: { header: '烟花类型', body: '选择将要发射的烟花类型。 选择“随机”是一个不错的选择！' },
    shellSize: { header: '烟花大小', body: '烟花的大小：以真实的烟花炮弹尺寸为模型，较大的炮弹具有更大的爆发力。但是，较大的尺寸需要更多的处理能力，并且可能会导致延迟。' },
    quality: { header: '画质', body: '整体图形质量。 如果动画运行不流畅，请尝试降低质量。' },
    skyLighting: { header: '天空照明', body: '烟花爆炸时照亮背景。 如果背景在屏幕上看起来太亮，请尝试将其设置为“暗淡”或“无”。' },
    scaleFactor: { header: '规模', body: '允许缩放所有烟花的大小。对于较大的烟花类型，可以稍微减小比例，尤其是在手机或平板电脑上。' },
    autoLaunch: { header: '自动发射', body: '启用此选项即可自动启动烟花序列，取消勾选你就可以手动控制烟花的发射' },
    finaleMode: { header: '结局模式', body: '发射强烈的烟花。 可能会导致延迟。 需要同时启用“自动发射”。' },
    hideControls: { header: '隐藏控制器', body: '隐藏屏幕顶部的半透明控件。 对于屏幕截图很有用。' },
    fullscreen: { header: '全屏', body: '切换全屏模式。' },
    longExposure: { header: '打开快门', body: '实验效果可以保留长时间的光线，类似于保持相机快门打开。' }
};

const nodeKeyToHelpKey = {
    shellTypeLabel: 'shellType', shellSizeLabel: 'shellSize', qualityLabel: 'quality',
    skyLightingLabel: 'skyLighting', scaleFactorLabel: 'scaleFactor', autoLaunchLabel: 'autoLaunch',
    finaleModeLabel: 'finaleMode', hideControlsLabel: 'hideControls', fullscreenLabel: 'fullscreen', longExposureLabel: 'longExposure'
};

const appNodes = {
    stageContainer: '.stage-container', canvasContainer: '.canvas-container', controls: '.controls',
    menu: '.menu', menuInnerWrap: '.menu__inner-wrap', pauseBtn: '.pause-btn', pauseBtnSVG: '.pause-btn use',
    soundBtn: '.sound-btn', soundBtnSVG: '.sound-btn use', shellType: '.shell-type', shellTypeLabel: '.shell-type-label',
    shellSize: '.shell-size', shellSizeLabel: '.shell-size-label', quality: '.quality-ui', qualityLabel: '.quality-ui-label',
    skyLighting: '.sky-lighting', skyLightingLabel: '.sky-lighting-label', scaleFactor: '.scaleFactor',
    scaleFactorLabel: '.scaleFactor-label', autoLaunch: '.auto-launch', autoLaunchLabel: '.auto-launch-label',
    finaleModeFormOption: '.form-option--finale-mode', finaleMode: '.finale-mode', finaleModeLabel: '.finale-mode-label',
    hideControls: '.hide-controls', hideControlsLabel: '.hide-controls-label', fullscreenFormOption: '.form-option--fullscreen',
    fullscreen: '.fullscreen', fullscreenLabel: '.fullscreen-label', longExposure: '.long-exposure', longExposureLabel: '.long-exposure-label',
    helpModal: '.help-modal', helpModalOverlay: '.help-modal__overlay', helpModalHeader: '.help-modal__header',
    helpModalBody: '.help-modal__body', helpModalCloseBtn: '.help-modal__close-btn'
};

Object.keys(appNodes).forEach(key => { appNodes[key] = document.querySelector(appNodes[key]); });
if (!fullscreenEnabled()) { appNodes.fullscreenFormOption.classList.add('remove'); }

function renderApp(state) {
    appNodes.quality.value = state.config.quality;
    appNodes.shellType.value = state.config.shell;
    appNodes.shellSize.value = state.config.size;
    appNodes.autoLaunch.checked = state.config.autoLaunch;
    appNodes.finaleMode.checked = state.config.finale;
    appNodes.skyLighting.value = state.config.skyLighting;
    appNodes.hideControls.checked = state.config.hideControls;
    appNodes.fullscreen.checked = state.fullscreen;
    appNodes.longExposure.checked = state.config.longExposure;
    appNodes.scaleFactor.value = state.config.scaleFactor.toFixed(2);
    appNodes.menuInnerWrap.style.opacity = state.openHelpTopic ? 0.12 : 1;
    appNodes.helpModal.classList.toggle('active', !!state.openHelpTopic);
    if (state.openHelpTopic) {
        const { header, body } = helpContent[state.openHelpTopic];
        appNodes.helpModalHeader.textContent = header;
        appNodes.helpModalBody.textContent = body;
    }
}
store.subscribe(renderApp);

function handleStateChange(state, prevState) {
    const canPlaySound = canPlaySoundSelector(state);
    const canPlaySoundPrev = canPlaySoundSelector(prevState);
    if (canPlaySound !== canPlaySoundPrev) {
        if (canPlaySound) { soundManager.resumeAll(); } else { soundManager.pauseAll(); }
    }
}
store.subscribe(handleStateChange);

function getConfigFromDOM() {
    return {
        quality: appNodes.quality.value, shell: appNodes.shellType.value, size: appNodes.shellSize.value,
        autoLaunch: appNodes.autoLaunch.checked, finale: appNodes.finaleMode.checked, skyLighting: appNodes.skyLighting.value,
        longExposure: appNodes.longExposure.checked, hideControls: appNodes.hideControls.checked, scaleFactor: parseFloat(appNodes.scaleFactor.value)
    };
};

const updateConfigNoEvent = () => updateConfig();
appNodes.quality.addEventListener('input', updateConfigNoEvent);
appNodes.shellType.addEventListener('input', updateConfigNoEvent);
appNodes.shellSize.addEventListener('input', updateConfigNoEvent);
appNodes.autoLaunch.addEventListener('click', () => setTimeout(updateConfig, 0));
appNodes.finaleMode.addEventListener('click', () => setTimeout(updateConfig, 0));
appNodes.skyLighting.addEventListener('input', updateConfigNoEvent);
appNodes.longExposure.addEventListener('click', () => setTimeout(updateConfig, 0));
appNodes.hideControls.addEventListener('click', () => setTimeout(updateConfig, 0));
appNodes.fullscreen.addEventListener('click', () => setTimeout(toggleFullscreen, 0));
appNodes.scaleFactor.addEventListener('input', () => { updateConfig(); handleResize(); });

Object.keys(nodeKeyToHelpKey).forEach(nodeKey => {
    const helpKey = nodeKeyToHelpKey[nodeKey];
    appNodes[nodeKey].addEventListener('click', () => { store.setState({ openHelpTopic: helpKey }); });
});
appNodes.helpModalCloseBtn.addEventListener('click', () => { store.setState({ openHelpTopic: null }); });
appNodes.helpModalOverlay.addEventListener('click', () => { store.setState({ openHelpTopic: null }); });

const COLOR_NAMES = Object.keys(COLOR);
const COLOR_CODES = COLOR_NAMES.map(colorName => COLOR[colorName]);
const COLOR_CODES_W_INVIS = [...COLOR_CODES, INVISIBLE];
const COLOR_CODE_INDEXES = COLOR_CODES_W_INVIS.reduce((obj, code, i) => { obj[code] = i; return obj; }, {});
const COLOR_TUPLES = {};
COLOR_CODES.forEach(hex => {
    COLOR_TUPLES[hex] = { r: parseInt(hex.substr(1, 2), 16), g: parseInt(hex.substr(3, 2), 16), b: parseInt(hex.substr(5, 2), 16), };
});

function randomColorSimple() { return COLOR_CODES[Math.random() * COLOR_CODES.length | 0]; }
let lastColor;
function randomColor(options) {
    const notSame = options && options.notSame;
    const notColor = options && options.notColor;
    const limitWhite = options && options.limitWhite;
    let color = randomColorSimple();
    if (limitWhite && color === COLOR.White && Math.random() < 0.6) { color = randomColorSimple(); }
    if (notSame) { while (color === lastColor) { color = randomColorSimple(); } } 
    else if (notColor) { while (color === notColor) { color = randomColorSimple(); } }
    lastColor = color;
    return color;
}
function whiteOrGold() { return Math.random() < 0.5 ? COLOR.Gold : COLOR.White; }
function makePistilColor(shellColor) {
    return (shellColor === COLOR.White || shellColor === COLOR.Gold) ? randomColor({ notColor: shellColor }) : whiteOrGold();
}

const crysanthemumShell = (size = 1) => {
    const glitter = Math.random() < 0.25;
    const singleColor = Math.random() < 0.72;
    const color = singleColor ? randomColor({ limitWhite: true }) : [randomColor(), randomColor({ notSame: true })];
    const pistil = singleColor && Math.random() < 0.42;
    const pistilColor = pistil && makePistilColor(color);
    const secondColor = singleColor && (Math.random() < 0.2 || color === COLOR.White) ? pistilColor || randomColor({ notColor: color, limitWhite: true }) : null;
    const streamers = !pistil && color !== COLOR.White && Math.random() < 0.42;
    let starDensity = glitter ? 1.1 : 1.25;
    if (isLowQuality) starDensity *= 0.8;
    if (isHighQuality) starDensity = 1.2;
    return { shellSize: size, spreadSize: 300 + size * 100, starLife: 900 + size * 200, starDensity, color, secondColor, glitter: glitter ? 'light' : '', glitterColor: whiteOrGold(), pistil, pistilColor, streamers };
};

const ghostShell = (size = 1) => {
    const shell = crysanthemumShell(size);
    shell.starLife *= 1.5;
    let ghostColor = randomColor({ notColor: COLOR.White });
    shell.streamers = true;
    const pistil = Math.random() < 0.42;
    const pistilColor = pistil && makePistilColor(ghostColor);
    shell.color = INVISIBLE;
    shell.secondColor = ghostColor;
    shell.glitter = '';
    return shell;
};

const strobeShell = (size = 1) => {
    const color = randomColor({ limitWhite: true });
    return { shellSize: size, spreadSize: 280 + size * 92, starLife: 1100 + size * 200, starLifeVariation: 0.40, starDensity: 1.1, color, glitter: 'light', glitterColor: COLOR.White, strobe: true, strobeColor: Math.random() < 0.5 ? COLOR.White : null, pistil: Math.random() < 0.5, pistilColor: makePistilColor(color) };
};

const palmShell = (size = 1) => {
    const color = randomColor();
    const thick = Math.random() < 0.5;
    return { shellSize: size, color, spreadSize: 250 + size * 75, starDensity: thick ? 0.15 : 0.4, starLife: 1800 + size * 200, glitter: thick ? 'thick' : 'heavy' };
};

const ringShell = (size = 1) => {
    const color = randomColor();
    const pistil = Math.random() < 0.75;
    return { shellSize: size, ring: true, color, spreadSize: 300 + size * 100, starLife: 900 + size * 200, starCount: 2.2 * PI_2 * (size + 1), pistil, pistilColor: makePistilColor(color), glitter: !pistil ? 'light' : '', glitterColor: color === COLOR.Gold ? COLOR.Gold : COLOR.White, streamers: Math.random() < 0.3 };
};

const crossetteShell = (size = 1) => {
    const color = randomColor({ limitWhite: true });
    return { shellSize: size, spreadSize: 300 + size * 100, starLife: 750 + size * 160, starLifeVariation: 0.4, starDensity: 0.85, color, crossette: true, pistil: Math.random() < 0.5, pistilColor: makePistilColor(color) };
};

const floralShell = (size = 1) => ({
    shellSize: size, spreadSize: 300 + size * 120, starDensity: 0.12, starLife: 500 + size * 50, starLifeVariation: 0.5,
    color: Math.random() < 0.65 ? 'random' : (Math.random() < 0.15 ? randomColor() : [randomColor(), randomColor({ notSame: true })]), floral: true
});

const fallingLeavesShell = (size = 1) => ({
    shellSize: size, color: INVISIBLE, spreadSize: 300 + size * 120, starDensity: 0.12, starLife: 500 + size * 50, starLifeVariation: 0.5, glitter: 'medium', glitterColor: COLOR.Gold, fallingLeaves: true
});

const willowShell = (size = 1) => ({
    shellSize: size, spreadSize: 300 + size * 100, starDensity: 0.6, starLife: 3000 + size * 300, glitter: 'willow', glitterColor: COLOR.Gold, color: INVISIBLE
});

const crackleShell = (size = 1) => {
    const color = Math.random() < 0.75 ? COLOR.Gold : randomColor();
    return { shellSize: size, spreadSize: 380 + size * 75, starDensity: isLowQuality ? 0.65 : 1, starLife: 600 + size * 100, starLifeVariation: 0.32, glitter: 'light', glitterColor: COLOR.Gold, color, crackle: true, pistil: Math.random() < 0.65, pistilColor: makePistilColor(color) };
};

const horsetailShell = (size = 1) => {
    const color = randomColor();
    return { shellSize: size, horsetail: true, color, spreadSize: 250 + size * 38, starDensity: 0.9, starLife: 2500 + size * 300, glitter: 'medium', glitterColor: Math.random() < 0.5 ? whiteOrGold() : color, strobe: color === COLOR.White };
};

function randomShellName() { return Math.random() < 0.5 ? 'Crysanthemum' : shellNames[(Math.random() * (shellNames.length - 1) + 1) | 0]; }
function randomShell(size) { if (IS_HEADER) return randomFastShell()(size); return shellTypes[randomShellName()](size); }
function shellFromConfig(size) { return shellTypes[shellNameSelector()](size); }
const fastShellBlacklist = ['Falling Leaves', 'Floral', 'Willow'];
function randomFastShell() {
    const isRandom = shellNameSelector() === 'Random';
    let shellName = isRandom ? randomShellName() : shellNameSelector();
    if (isRandom) { while (fastShellBlacklist.includes(shellName)) { shellName = randomShellName(); } }
    return shellTypes[shellName];
}

const shellTypes = {
    'Random': randomShell, 'Crackle': crackleShell, 'Crossette': crossetteShell, 'Crysanthemum': crysanthemumShell,
    'Falling Leaves': fallingLeavesShell, 'Floral': floralShell, 'Ghost': ghostShell, 'Horse Tail': horsetailShell,
    'Palm': palmShell, 'Ring': ringShell, 'Strobe': strobeShell, 'Willow': willowShell
};
const shellNames = Object.keys(shellTypes);

function init() {
    document.querySelector('.loading-init').remove();
    appNodes.stageContainer.classList.remove('remove');
    let options = '';
    shellNames.forEach(opt => options += `<option value="${opt}">${opt}</option>`);
    appNodes.shellType.innerHTML = options;
    options = '';
    ['3"', '4"', '6"', '8"', '12"', '16"'].forEach((opt, i) => options += `<option value="${i}">${opt}</option>`);
    appNodes.shellSize.innerHTML = options;
    function setOptionsForSelect(node, options) { node.innerHTML = options.reduce((acc, opt) => acc += `<option value="${opt.value}">${opt.label}</option>`, ''); }
    setOptionsForSelect(appNodes.quality, [{ label: '低', value: QUALITY_LOW }, { label: '正常', value: QUALITY_NORMAL }, { label: '高', value: QUALITY_HIGH }]);
    setOptionsForSelect(appNodes.skyLighting, [{ label: '无', value: SKY_LIGHT_NONE }, { label: '暗淡', value: SKY_LIGHT_DIM }, { label: '正常', value: SKY_LIGHT_NORMAL }]);
    setOptionsForSelect(appNodes.scaleFactor, [0.5, 0.62, 0.75, 0.9, 1.0, 1.5, 2.0].map(value => ({ value: value.toFixed(2), label: `${value*100}%` })));

    // ★ 初始化音频池（提前创建好音频对象，避免每次爆炸都 new Audio）
    soundManager.init();

    togglePause(false);
    renderApp(store.state);
    configDidUpdate();
}

function fitShellPositionInBoundsH(position) { const edge = 0.18; return (1 - edge * 2) * position + edge; }
function fitShellPositionInBoundsV(position) { return position * 0.75; }
function getRandomShellPositionH() { return fitShellPositionInBoundsH(Math.random()); }
function getRandomShellPositionV() { return fitShellPositionInBoundsV(Math.random()); }
function getRandomShellSize() {
    const baseSize = shellSizeSelector();
    const maxVariance = Math.min(2.5, baseSize);
    const variance = Math.random() * maxVariance;
    const size = baseSize - variance;
    const height = maxVariance === 0 ? Math.random() : 1 - (variance / maxVariance);
    const centerOffset = Math.random() * (1 - height * 0.65) * 0.5;
    const x = Math.random() < 0.5 ? 0.5 - centerOffset : 0.5 + centerOffset;
    return { size, x: fitShellPositionInBoundsH(x), height: fitShellPositionInBoundsV(height) };
}

// 获取当前屏幕上的总粒子数（用于性能熔断）
function getCurrentParticleCount() {
    return Star.total + Spark.total;
}

function launchShellFromConfig(event) {
    const shell = new Shell(shellFromConfig(shellSizeSelector()));
    const w = mainStage.width, h = mainStage.height;
    shell.launch(event ? event.x / w : getRandomShellPositionH(), event ? 1 - event.y / h : getRandomShellPositionV());
}

function seqRandomShell() {
    const size = getRandomShellSize();
    const shell = new Shell(shellFromConfig(size.size));
    shell.launch(size.x, size.height);
    let extraDelay = shell.starLife;
    if (shell.fallingLeaves) { extraDelay = 4600; }
    return 900 + Math.random() * 600 + extraDelay;
}

function seqRandomFastShell() {
    const shellType = randomFastShell();
    const size = getRandomShellSize();
    const shell = new Shell(shellType(size.size));
    shell.launch(size.x, size.height);
    let extraDelay = shell.starLife;
    return 900 + Math.random() * 600 + extraDelay;
}

function seqTwoRandom() {
    const size1 = getRandomShellSize(), size2 = getRandomShellSize();
    const shell1 = new Shell(shellFromConfig(size1.size)), shell2 = new Shell(shellFromConfig(size2.size));
    const leftOffset = Math.random() * 0.2 - 0.1, rightOffset = Math.random() * 0.2 - 0.1;
    shell1.launch(0.3 + leftOffset, size1.height);
    setTimeout(() => { shell2.launch(0.7 + rightOffset, size2.height); }, 100);
    let extraDelay = Math.max(shell1.starLife, shell2.starLife);
    if (shell1.fallingLeaves || shell2.fallingLeaves) { extraDelay = 4600; }
    return 900 + Math.random() * 600 + extraDelay;
}

function seqTriple() {
    const shellType = randomFastShell();
    const baseSize = shellSizeSelector();
    const smallSize = Math.max(0, baseSize - 1.25);
    const offset = Math.random() * 0.08 - 0.04;
    const shell1 = new Shell(shellType(baseSize));
    shell1.launch(0.5 + offset, 0.7);
    const leftDelay = 1000 + Math.random() * 400, rightDelay = 1000 + Math.random() * 400;
    setTimeout(() => {
        const offset = Math.random() * 0.08 - 0.04;
        const shell2 = new Shell(shellType(smallSize));
        shell2.launch(0.2 + offset, 0.1);
    }, leftDelay);
    setTimeout(() => {
        const offset = Math.random() * 0.08 - 0.04;
        const shell3 = new Shell(shellType(smallSize));
        shell3.launch(0.8 + offset, 0.1);
    }, rightDelay);
    return 4000;
}

function seqPyramid() {
    const barrageCountHalf = IS_DESKTOP ? 7 : 4;
    const largeSize = shellSizeSelector();
    const smallSize = Math.max(0, largeSize - 3);
    const randomMainShell = Math.random() < 0.78 ? crysanthemumShell : ringShell;
    const randomSpecialShell = randomShell;
    function launchShell(x, useSpecial) {
        const isRandom = shellNameSelector() === 'Random';
        let shellType = isRandom ? useSpecial ? randomSpecialShell : randomMainShell : shellTypes[shellNameSelector()];
        const shell = new Shell(shellType(useSpecial ? largeSize : smallSize));
        const height = x <= 0.5 ? x / 0.5 : (1 - x) / 0.5;
        shell.launch(x, useSpecial ? 0.75 : height * 0.42);
    }
    let count = 0, delay = 0;
    while (count <= barrageCountHalf) {
        if (count === barrageCountHalf) { setTimeout(() => { launchShell(0.5, true); }, delay); } 
        else {
            const offset = count / barrageCountHalf * 0.5;
            const delayOffset = Math.random() * 30 + 30;
            setTimeout(() => { launchShell(offset, false); }, delay);
            setTimeout(() => { launchShell(1 - offset, false); }, delay + delayOffset);
        }
        count++; delay += 200;
    }
    return 3400 + barrageCountHalf * 250;
}

function seqSmallBarrage() {
    seqSmallBarrage.lastCalled = Date.now();
    const barrageCount = IS_DESKTOP ? 11 : 5;
    const specialIndex = IS_DESKTOP ? 3 : 1;
    const shellSize = Math.max(0, shellSizeSelector() - 2);
    const randomMainShell = Math.random() < 0.78 ? crysanthemumShell : ringShell;
    const randomSpecialShell = randomFastShell();
    function launchShell(x, useSpecial) {
        const isRandom = shellNameSelector() === 'Random';
        let shellType = isRandom ? useSpecial ? randomSpecialShell : randomMainShell : shellTypes[shellNameSelector()];
        const shell = new Shell(shellType(shellSize));
        const height = (Math.cos(x * 5 * Math.PI + PI_HALF) + 1) / 2;
        shell.launch(x, height * 0.75);
    }
    let count = 0, delay = 0;
    while (count < barrageCount) {
        if (count === 0) { launchShell(0.5, false); count += 1; } 
        else {
            const offset = (count + 1) / barrageCount / 2;
            const delayOffset = Math.random() * 30 + 30;
            const useSpecial = count === specialIndex;
            setTimeout(() => { launchShell(0.5 + offset, useSpecial); }, delay);
            setTimeout(() => { launchShell(0.5 - offset, useSpecial); }, delay + delayOffset);
            count += 2;
        }
        delay += 200;
    }
    return 3400 + barrageCount * 120;
}
seqSmallBarrage.cooldown = 15000;
seqSmallBarrage.lastCalled = Date.now();

const sequences = [seqRandomShell, seqTwoRandom, seqTriple, seqPyramid, seqSmallBarrage];
let isFirstSeq = true;
const finaleCount = 32;
let currentFinaleCount = 0;

function startSequence() {
    if (isFirstSeq) {
        isFirstSeq = false;
        if (IS_HEADER) { return seqTwoRandom(); } 
        else {
            const shell = new Shell(crysanthemumShell(shellSizeSelector()));
            shell.launch(0.5, 0.5);
            return 2400;
        }
    }
    if (finaleSelector()) {
        seqRandomFastShell();
        if (currentFinaleCount < finaleCount) { currentFinaleCount++; return 170; } 
        else { currentFinaleCount = 0; return 6000; }
    }
    const rand = Math.random();
    if (rand < 0.08 && Date.now() - seqSmallBarrage.lastCalled > seqSmallBarrage.cooldown) { return seqSmallBarrage(); }
    if (rand < 0.1) { return seqPyramid(); }
    if (rand < 0.6 && !IS_HEADER) { return seqRandomShell(); } 
    else if (rand < 0.8) { return seqTwoRandom(); } 
    else if (rand < 1) { return seqTriple(); }
}

let activePointerCount = 0;
let isUpdatingSpeed = false;
let lastLaunchTime = 0; // 记录上一次发射时间，用于冷却

// ★ 已完全取消顶部三个隐藏按钮（暂停/静音/菜单），点击屏幕任何位置都只放烟花
function handlePointerStart(event) {
    activePointerCount++;
    // 还没点击“开启”（或点击“开启”的同一瞬间）时不发射，避免烟花在遮罩层后面偷偷燃放
    if (!window.__nyStarted) return;
    if (!isRunning()) return;
    if (updateSpeedFromEvent(event)) { isUpdatingSpeed = true; } 
    else if (event.onCanvas) {
        // ================= 性能优化：发射冷却 + 粒子总数熔断 =================
        const now = Date.now();
        // 1. 发射冷却 150ms
        if (now - lastLaunchTime < LAUNCH_COOLDOWN) {
            return; 
        }
        // 2. 粒子总数熔断（超过8000个粒子暂时停止响应）
        if (getCurrentParticleCount() > MAX_PARTICLES) {
            return; 
        }
        lastLaunchTime = now;
        // ====================================================================
        launchShellFromConfig(event);
    }
}

function handlePointerEnd(event) { activePointerCount--; isUpdatingSpeed = false; }
function handlePointerMove(event) { if (!isRunning()) return; if (isUpdatingSpeed) { updateSpeedFromEvent(event); } }
function handleKeydown(event) {
    if (event.keyCode === 80) { togglePause(); } 
    else if (event.keyCode === 79) { toggleMenu(); } 
    else if (event.keyCode === 27) { toggleMenu(false); }
}

mainStage.addEventListener('pointerstart', handlePointerStart);
mainStage.addEventListener('pointerend', handlePointerEnd);
mainStage.addEventListener('pointermove', handlePointerMove);
window.addEventListener('keydown', handleKeydown);

let lastContainerW = 0, lastContainerH = 0;
function handleResize() {
    const w = window.innerWidth, h = window.innerHeight;
    const containerW = Math.min(w, MAX_WIDTH);
    const containerH = w <= 420 ? h : Math.min(h, MAX_HEIGHT);
    // 尺寸未变化（例如手机浏览器地址栏伸缩引起的重复事件）时直接跳过，避免重建画布
    if (containerW === lastContainerW && containerH === lastContainerH) { return; }
    lastContainerW = containerW;
    lastContainerH = containerH;
    appNodes.stageContainer.style.width = containerW + 'px';
    appNodes.stageContainer.style.height = containerH + 'px';
    stages.forEach(stage => stage.resize(containerW, containerH));
    const scaleFactor = scaleFactorSelector();
    stageW = containerW / scaleFactor;
    stageH = containerH / scaleFactor;
}

handleResize();
// resize 事件防抖：手机旋转 / 微信工具栏伸缩时不会连续反复重建画布
let resizeTimer = null;
window.addEventListener('resize', function () {
    if (resizeTimer) { clearTimeout(resizeTimer); }
    resizeTimer = setTimeout(function () {
        resizeTimer = null;
        handleResize();
    }, 180);
});

let currentFrame = 0, speedBarOpacity = 0, autoLaunchTime = 0;
const speedBarEl = document.getElementById('speed-bar');
let lastSpeedBarStyle = '';

// 调速热区（canvas CSS 像素坐标）：
//   · 手机 / 微信：房屋剪影的上半部分，左右各留 SPEED_SIDE_GUARD 的边距避开系统返回手势；
//                  高度不足时向上借天空补足触控高度
//   · 电脑端：整座房屋（上下部分都可以）且占满全宽，方便鼠标拖动
// 蓝色速度条固定在屏幕最底部，由独立 DOM 层绘制（#speed-bar）：
// 原来画在主画布上，会被 z-index 100 的城市剪影（底部完全不透明）挡住，所以电脑端看不见。
const SPEED_ZONE_MIN_HEIGHT = 36;   // 手机上房屋较矮时保证的最小触控高度（不足部分向上借天空，不向下扩）
const SPEED_FALLBACK_HEIGHT = 44;  // 取不到城市剪影时的回退高度
const SPEED_SIDE_GUARD = 28;       // 手机左右各留 28px，避开屏幕边缘返回手势
function getSpeedZone() {
    const w = mainStage.width, h = mainStage.height;
    const side = IS_LITE_DEVICE ? Math.min(SPEED_SIDE_GUARD, Math.max(0, w * 0.12)) : 0;
    const left = side, right = Math.max(left + 1, w - side);
    let top = -1, bottom = -1;
    const cityEl = document.querySelector('.city');
    if (cityEl && cityEl.getBoundingClientRect && mainStage.canvas) {
        const cityRect = cityEl.getBoundingClientRect();
        const canvasRect = mainStage.canvas.getBoundingClientRect();
        if (cityRect.height > 0 && canvasRect.height > 0) {
            const lineY = cityRect.top - canvasRect.top;   // 天际线：房屋上沿
            const cityH = cityRect.height;
            top = lineY;                                   // 从房屋上沿开始
            const houseRatio = IS_LITE_DEVICE ? 0.5 : 1;   // 手机取上半部分，电脑取整座房屋
            bottom = lineY + cityH * houseRatio;
            if (IS_LITE_DEVICE && bottom - top < SPEED_ZONE_MIN_HEIGHT) {
                top = Math.max(0, bottom - SPEED_ZONE_MIN_HEIGHT);
            }
        }
    }
    if (top < 0 || bottom <= top) {
        // 回退：找不到城市剪影时，仍取底部上方一条横带
        bottom = Math.max(0, h - 44);
        top = Math.max(0, bottom - SPEED_FALLBACK_HEIGHT);
    }
    top = Math.max(0, Math.min(top, h - 1));
    bottom = Math.min(bottom, h);
    return { left: left, right: right, top: top, bottom: bottom };
}

// 把速度条状态同步到 DOM：固定屏幕最底部，宽度按当前速度缩放
function syncSpeedBar() {
    if (!speedBarEl) { return; }
    const alpha = Math.max(0, Math.min(1, speedBarOpacity));
    const key = alpha.toFixed(3) + '|' + simSpeed.toFixed(4);
    if (key === lastSpeedBarStyle) { return; }
    lastSpeedBarStyle = key;
    speedBarEl.style.opacity = alpha.toFixed(3);
    speedBarEl.style.visibility = alpha > 0 ? 'visible' : 'hidden';
    speedBarEl.style.transform = 'scaleX(' + simSpeed.toFixed(4) + ')';
}

function updateSpeedFromEvent(event) {
    const z = getSpeedZone();
    const inZone = event.x >= z.left && event.x <= z.right && event.y >= z.top && event.y <= z.bottom;
    if (isUpdatingSpeed || inZone) {
        // 速度映射与热区左右边界一致：热区最左 = 0（最慢），最右 = 1（最快）
        const newSpeed = (event.x - z.left) / (z.right - z.left);
        simSpeed = Math.min(Math.max(newSpeed, 0), 1);
        speedBarOpacity = 1;
        syncSpeedBar();
        return true;
    }
    return false;
}

function updateGlobals(timeStep, lag) {
    currentFrame++;
    if (!isUpdatingSpeed) {
        speedBarOpacity -= lag / 30;
        if (speedBarOpacity < 0) { speedBarOpacity = 0; }
    }
    syncSpeedBar();
    if (store.state.config.autoLaunch) {
        autoLaunchTime -= timeStep;
        if (autoLaunchTime <= 0) { autoLaunchTime = startSequence() * 1.25; }
    }
}

function update(frameTime, lag) {
    if (!isRunning()) return;
    const width = stageW, height = stageH;
    const timeStep = frameTime * simSpeed, speed = simSpeed * lag;
    updateGlobals(timeStep, lag);
    const starDrag = 1 - (1 - Star.airDrag) * speed;
    const starDragHeavy = 1 - (1 - Star.airDragHeavy) * speed;
    const sparkDrag = 1 - (1 - Spark.airDrag) * speed;
    const gAcc = timeStep / 1000 * GRAVITY;
    COLOR_CODES_W_INVIS.forEach(color => {
        const stars = Star.active[color];
        for (let i = stars.length - 1; i >= 0; i = i - 1) {
            const star = stars[i];
            if (star.updateFrame === currentFrame) { continue; }
            star.updateFrame = currentFrame;
            star.life -= timeStep;
            if (star.life <= 0) { stars.splice(i, 1); Star.returnInstance(star); } 
            else {
                const burnRate = Math.pow(star.life / star.fullLife, 0.5);
                const burnRateInverse = 1 - burnRate;
                star.prevX = star.x; star.prevY = star.y;
                star.x += star.speedX * speed; star.y += star.speedY * speed;
                if (!star.heavy) { star.speedX *= starDrag; star.speedY *= starDrag; } 
                else { star.speedX *= starDragHeavy; star.speedY *= starDragHeavy; }
                star.speedY += gAcc;
                if (star.spinRadius) {
                    star.spinAngle += star.spinSpeed * speed;
                    star.x += Math.sin(star.spinAngle) * star.spinRadius * speed;
                    star.y += Math.cos(star.spinAngle) * star.spinRadius * speed;
                }
                if (star.sparkFreq) {
                    star.sparkTimer -= timeStep;
                    if (Spark.total >= MAX_SPARKS) {
                        star.sparkTimer = 0;   // 达到火花上限时不再补发，避免解除限制瞬间爆发
                    } else {
                        while (star.sparkTimer < 0) {
                            star.sparkTimer += star.sparkFreq * 0.75 + star.sparkFreq * burnRateInverse * 4;
                            Spark.add(star.x, star.y, star.sparkColor, Math.random() * PI_2, Math.random() * star.sparkSpeed * burnRate, star.sparkLife * 0.8 + Math.random() * star.sparkLifeVariation * star.sparkLife);
                            if (Spark.total >= MAX_SPARKS) { star.sparkTimer = 0; break; }
                        }
                    }
                }
                if (star.life < star.transitionTime) {
                    if (star.secondColor && !star.colorChanged) {
                        star.colorChanged = true; star.color = star.secondColor;
                        stars.splice(i, 1); Star.active[star.secondColor].push(star);
                        if (star.secondColor === INVISIBLE) { star.sparkFreq = 0; }
                    }
                    if (star.strobe) { star.visible = Math.floor(star.life / star.strobeFreq) % 3 === 0; }
                }
            }
        }
        const sparks = Spark.active[color];
        for (let i = sparks.length - 1; i >= 0; i = i - 1) {
            const spark = sparks[i];
            spark.life -= timeStep;
            if (spark.life <= 0) { sparks.splice(i, 1); Spark.returnInstance(spark); } 
            else {
                spark.prevX = spark.x; spark.prevY = spark.y;
                spark.x += spark.speedX * speed; spark.y += spark.speedY * speed;
                spark.speedX *= sparkDrag; spark.speedY *= sparkDrag; spark.speedY += gAcc;
            }
        }
    });
    render(speed);
}

function render(speed) {
    const { dpr } = mainStage;
    const width = stageW, height = stageH;
    const trailsCtx = trailsStage.ctx, mainCtx = mainStage.ctx;
    if (skyLightingSelector() !== SKY_LIGHT_NONE) { colorSky(speed); }
    const scaleFactor = scaleFactorSelector();
    trailsCtx.scale(dpr * scaleFactor, dpr * scaleFactor);
    mainCtx.scale(dpr * scaleFactor, dpr * scaleFactor);
    trailsCtx.globalCompositeOperation = 'source-over';
    trailsCtx.fillStyle = `rgba(0, 0, 0, ${store.state.config.longExposure ? 0.0025 : 0.175 * speed})`;
    trailsCtx.fillRect(0, 0, width, height);
    mainCtx.clearRect(0, 0, width, height);
    while (BurstFlash.active.length) {
        const bf = BurstFlash.active.pop();
        const burstGradient = trailsCtx.createRadialGradient(bf.x, bf.y, 0, bf.x, bf.y, bf.radius);
        burstGradient.addColorStop(0.024, 'rgba(255, 255, 255, 1)');
        burstGradient.addColorStop(0.125, 'rgba(255, 160, 20, 0.2)');
        burstGradient.addColorStop(0.32, 'rgba(255, 140, 20, 0.11)');
        burstGradient.addColorStop(1, 'rgba(255, 120, 20, 0)');
        trailsCtx.fillStyle = burstGradient;
        trailsCtx.fillRect(bf.x - bf.radius, bf.y - bf.radius, bf.radius * 2, bf.radius * 2);
        BurstFlash.returnInstance(bf);
    }
    trailsCtx.globalCompositeOperation = 'lighten';
    trailsCtx.lineWidth = Star.drawWidth;
    trailsCtx.lineCap = isLowQuality ? 'square' : 'round';
    mainCtx.strokeStyle = '#fff';
    mainCtx.lineWidth = 1;
    mainCtx.beginPath();
    COLOR_CODES.forEach(color => {
        const stars = Star.active[color];
        trailsCtx.strokeStyle = color;
        trailsCtx.beginPath();
        stars.forEach(star => {
            if (star.visible) {
                trailsCtx.moveTo(star.x, star.y); trailsCtx.lineTo(star.prevX, star.prevY);
                mainCtx.moveTo(star.x, star.y); mainCtx.lineTo(star.x - star.speedX * 1.6, star.y - star.speedY * 1.6);
            }
        });
        trailsCtx.stroke();
    });
    mainCtx.stroke();
    trailsCtx.lineWidth = Spark.drawWidth;
    trailsCtx.lineCap = 'butt';
    COLOR_CODES.forEach(color => {
        const sparks = Spark.active[color];
        trailsCtx.strokeStyle = color;
        trailsCtx.beginPath();
        sparks.forEach(spark => { trailsCtx.moveTo(spark.x, spark.y); trailsCtx.lineTo(spark.prevX, spark.prevY); });
        trailsCtx.stroke();
    });
    trailsCtx.setTransform(1, 0, 0, 1, 0, 0);
    mainCtx.setTransform(1, 0, 0, 1, 0, 0);
}

const currentSkyColor = { r: 0, g: 0, b: 0 };
const targetSkyColor = { r: 0, g: 0, b: 0 };
let lastSkyColorCss = '';

function colorSky(speed) {
    const maxSkySaturation = skyLightingSelector() * 15;
    const maxStarCount = 500;
    let totalStarCount = 0;
    targetSkyColor.r = 0; targetSkyColor.g = 0; targetSkyColor.b = 0;
    COLOR_CODES.forEach(color => {
        const tuple = COLOR_TUPLES[color];
        const count = Star.active[color].length;
        totalStarCount += count;
        targetSkyColor.r += tuple.r * count; targetSkyColor.g += tuple.g * count; targetSkyColor.b += tuple.b * count;
    });
    const intensity = Math.pow(Math.min(1, totalStarCount / maxStarCount), 0.3);
    const maxColorComponent = Math.max(1, targetSkyColor.r, targetSkyColor.g, targetSkyColor.b);
    targetSkyColor.r = targetSkyColor.r / maxColorComponent * maxSkySaturation * intensity;
    targetSkyColor.g = targetSkyColor.g / maxColorComponent * maxSkySaturation * intensity;
    targetSkyColor.b = targetSkyColor.b / maxColorComponent * maxSkySaturation * intensity;
    const colorChange = 10;
    currentSkyColor.r += (targetSkyColor.r - currentSkyColor.r) / colorChange * speed;
    currentSkyColor.g += (targetSkyColor.g - currentSkyColor.g) / colorChange * speed;
    currentSkyColor.b += (targetSkyColor.b - currentSkyColor.b) / colorChange * speed;
    // 只有颜色真正变化时才写样式，避免每帧都触发样式计算
    const skyCss = `rgb(${currentSkyColor.r | 0}, ${currentSkyColor.g | 0}, ${currentSkyColor.b | 0})`;
    if (skyCss !== lastSkyColorCss) {
        lastSkyColorCss = skyCss;
        appNodes.canvasContainer.style.backgroundColor = skyCss;
    }
}

mainStage.addEventListener('ticker', update);

function createParticleArc(start, arcLength, count, randomness, particleFactory) {
    const angleDelta = arcLength / count;
    const end = start + arcLength - (angleDelta * 0.5);
    if (end > start) {
        for (let angle = start; angle < end; angle = angle + angleDelta) { particleFactory(angle + Math.random() * angleDelta * randomness); }
    } else {
        for (let angle = start; angle > end; angle = angle + angleDelta) { particleFactory(angle + Math.random() * angleDelta * randomness); }
    }
}

function createBurst(count, particleFactory, startAngle = 0, arcLength = PI_2) {
    const R = 0.5 * Math.sqrt(count / Math.PI);
    const C = 2 * R * Math.PI;
    const C_HALF = C / 2;
    for (let i = 0; i <= C_HALF; i++) {
        const ringAngle = i / C_HALF * PI_HALF;
        const ringSize = Math.cos(ringAngle);
        const partsPerFullRing = C * ringSize;
        const partsPerArc = partsPerFullRing * (arcLength / PI_2);
        const angleInc = PI_2 / partsPerFullRing;
        const angleOffset = Math.random() * angleInc + startAngle;
        const maxRandomAngleOffset = angleInc * 0.33;
        for (let i = 0; i < partsPerArc; i++) {
            const randomAngleOffset = Math.random() * maxRandomAngleOffset;
            let angle = angleInc * i + angleOffset + randomAngleOffset;
            particleFactory(angle, ringSize);
        }
    }
}

function crossetteEffect(star) {
    const startAngle = Math.random() * PI_HALF;
    createParticleArc(startAngle, PI_2, 4, 0.5, (angle) => {
        Star.add(star.x, star.y, star.color, angle, Math.random() * 0.6 + 0.75, 600);
    });
}

function floralEffect(star) {
    const count = 12 + 6 * quality;
    createBurst(count, (angle, speedMult) => {
        Star.add(star.x, star.y, star.color, angle, speedMult * 2.4, 1000 + Math.random() * 300, star.speedX, star.speedY);
    });
    BurstFlash.add(star.x, star.y, 46);
    soundManager.playSound('burstSmall');
}

function fallingLeavesEffect(star) {
    createBurst(7, (angle, speedMult) => {
        const newStar = Star.add(star.x, star.y, INVISIBLE, angle, speedMult * 2.4, 2400 + Math.random() * 600, star.speedX, star.speedY);
        newStar.sparkColor = COLOR.Gold;
        newStar.sparkFreq = 144 / quality;
        newStar.sparkSpeed = 0.28;
        newStar.sparkLife = 750;
        newStar.sparkLifeVariation = 3.2;
    });
    BurstFlash.add(star.x, star.y, 46);
    soundManager.playSound('burstSmall');
}

function crackleEffect(star) {
    const count = isHighQuality ? 32 : 16;
    createParticleArc(0, PI_2, count, 1.8, (angle) => {
        Spark.add(star.x, star.y, COLOR.Gold, angle, Math.pow(Math.random(), 0.45) * 2.4, 300 + Math.random() * 200);
    });
}

class Shell {
    constructor(options) {
        Object.assign(this, options);
        this.starLifeVariation = options.starLifeVariation || 0.125;
        this.color = options.color || randomColor();
        this.glitterColor = options.glitterColor || this.color;
        if (!this.starCount) {
            const density = options.starDensity || 1;
            const scaledSize = this.spreadSize / 54;
            this.starCount = Math.max(6, scaledSize * scaledSize * density);
        }
    }
    launch(position, launchHeight) {
        const width = stageW, height = stageH;
        const hpad = 60, vpad = 50;
        const minHeightPercent = 0.45;
        const minHeight = height - height * minHeightPercent;
        const launchX = position * (width - hpad * 2) + hpad;
        const launchY = height;
        const burstY = minHeight - (launchHeight * (minHeight - vpad));
        const launchDistance = launchY - burstY;
        const launchVelocity = Math.pow(launchDistance * 0.04, 0.64);
        const comet = this.comet = Star.add(
            launchX, launchY,
            typeof this.color === 'string' && this.color !== 'random' ? this.color : COLOR.White,
            Math.PI, launchVelocity * (this.horsetail ? 1.2 : 1),
            launchVelocity * (this.horsetail ? 100 : 400)
        );
        comet.heavy = true;
        comet.spinRadius = MyMath.random(0.32, 0.85);
        comet.sparkFreq = 32 / quality;
        if (isHighQuality) comet.sparkFreq = 8;
        comet.sparkLife = 320;
        comet.sparkLifeVariation = 3;
        if (this.glitter === 'willow' || this.fallingLeaves) {
            comet.sparkFreq = 20 / quality;
            comet.sparkSpeed = 0.5;
            comet.sparkLife = 500;
        }
        if (this.color === INVISIBLE) { comet.sparkColor = COLOR.Gold; }
        if (Math.random() > 0.4 && !this.horsetail) {
            comet.secondColor = INVISIBLE;
            comet.transitionTime = Math.pow(Math.random(), 1.5) * 700 + 500;
        }
        comet.onDeath = comet => this.burst(comet.x, comet.y);
        soundManager.playSound('lift');
    }
    burst(x, y) {
        const speed = this.spreadSize / 96;
        let color, onDeath, sparkFreq, sparkSpeed, sparkLife;
        let sparkLifeVariation = 0.25;
        let playedDeathSound = false;
        if (this.crossette) onDeath = (star) => { if (!playedDeathSound) { soundManager.playSound('crackleSmall'); playedDeathSound = true; } crossetteEffect(star); };
        if (this.crackle) onDeath = (star) => { if (!playedDeathSound) { soundManager.playSound('crackle'); playedDeathSound = true; } crackleEffect(star); };
        if (this.floral) onDeath = floralEffect;
        if (this.fallingLeaves) onDeath = fallingLeavesEffect;
        if (this.glitter === 'light') { sparkFreq = 400; sparkSpeed = 0.3; sparkLife = 300; sparkLifeVariation = 2; } 
        else if (this.glitter === 'medium') { sparkFreq = 200; sparkSpeed = 0.44; sparkLife = 700; sparkLifeVariation = 2; } 
        else if (this.glitter === 'heavy') { sparkFreq = 80; sparkSpeed = 0.8; sparkLife = 1400; sparkLifeVariation = 2; } 
        else if (this.glitter === 'thick') { sparkFreq = 16; sparkSpeed = isHighQuality ? 1.65 : 1.5; sparkLife = 1400; sparkLifeVariation = 3; } 
        else if (this.glitter === 'streamer') { sparkFreq = 32; sparkSpeed = 1.05; sparkLife = 620; sparkLifeVariation = 2; } 
        else if (this.glitter === 'willow') { sparkFreq = 120; sparkSpeed = 0.34; sparkLife = 1400; sparkLifeVariation = 3.8; }
        sparkFreq = sparkFreq / quality;
        let firstStar = true;
        const starFactory = (angle, speedMult) => {
            const standardInitialSpeed = this.spreadSize / 1800;
            const star = Star.add(x, y, color || randomColor(), angle, speedMult * speed, this.starLife + Math.random() * this.starLife * this.starLifeVariation, this.horsetail ? this.comet && this.comet.speedX : 0, this.horsetail ? this.comet && this.comet.speedY : -standardInitialSpeed);
            if (this.secondColor) { star.transitionTime = this.starLife * (Math.random() * 0.05 + 0.32); star.secondColor = this.secondColor; }
            if (this.strobe) {
                star.transitionTime = this.starLife * (Math.random() * 0.08 + 0.46);
                star.strobe = true;
                star.strobeFreq = Math.random() * 20 + 40;
                if (this.strobeColor) { star.secondColor = this.strobeColor; }
            }
            star.onDeath = onDeath;
            if (this.glitter) {
                star.sparkFreq = sparkFreq; star.sparkSpeed = sparkSpeed;
                star.sparkLife = sparkLife; star.sparkLifeVariation = sparkLifeVariation;
                star.sparkColor = this.glitterColor; star.sparkTimer = Math.random() * star.sparkFreq;
            }
        };
        if (typeof this.color === 'string') {
            if (this.color === 'random') { color = null; } else { color = this.color; }
            if (this.ring) {
                const ringStartAngle = Math.random() * Math.PI;
                const ringSquash = Math.pow(Math.random(), 2) * 0.85 + 0.15;
                createParticleArc(0, PI_2, this.starCount, 0, angle => {
                    const initSpeedX = Math.sin(angle) * speed * ringSquash;
                    const initSpeedY = Math.cos(angle) * speed;
                    const newSpeed = MyMath.pointDist(0, 0, initSpeedX, initSpeedY);
                    const newAngle = MyMath.pointAngle(0, 0, initSpeedX, initSpeedY) + ringStartAngle;
                    const star = Star.add(x, y, color, newAngle, newSpeed, this.starLife + Math.random() * this.starLife * this.starLifeVariation);
                    if (this.glitter) {
                        star.sparkFreq = sparkFreq; star.sparkSpeed = sparkSpeed;
                        star.sparkLife = sparkLife; star.sparkLifeVariation = sparkLifeVariation;
                        star.sparkColor = this.glitterColor; star.sparkTimer = Math.random() * star.sparkFreq;
                    }
                });
            } else { createBurst(this.starCount, starFactory); }
        } else if (Array.isArray(this.color)) {
            if (Math.random() < 0.5) {
                const start = Math.random() * Math.PI;
                const start2 = start + Math.PI;
                const arc = Math.PI;
                color = this.color[0];
                createBurst(this.starCount, starFactory, start, arc);
                color = this.color[1];
                createBurst(this.starCount, starFactory, start2, arc);
            } else {
                color = this.color[0];
                createBurst(this.starCount / 2, starFactory);
                color = this.color[1];
                createBurst(this.starCount / 2, starFactory);
            }
        } else { throw new Error('Invalid shell color. Expected string or array of strings, but got: ' + this.color); }
        if (this.pistil) {
            const innerShell = new Shell({
                spreadSize: this.spreadSize * 0.5, starLife: this.starLife * 0.6, starLifeVariation: this.starLifeVariation,
                starDensity: 1.4, color: this.pistilColor, glitter: 'light',
                glitterColor: this.pistilColor === COLOR.Gold ? COLOR.Gold : COLOR.White
            });
            innerShell.burst(x, y);
        }
        if (this.streamers) {
            const innerShell = new Shell({
                spreadSize: this.spreadSize * 0.9, starLife: this.starLife * 0.8, starLifeVariation: this.starLifeVariation,
                starCount: Math.floor(Math.max(6, this.spreadSize / 45)), color: COLOR.White, glitter: 'streamer'
            });
            innerShell.burst(x, y);
        }
        BurstFlash.add(x, y, this.spreadSize / 4);
        if (this.comet) {
            const maxDiff = 2;
            const sizeDifferenceFromMaxSize = Math.min(maxDiff, shellSizeSelector() - this.shellSize);
            const soundScale = (1 - sizeDifferenceFromMaxSize / maxDiff) * 0.3 + 0.7;
            soundManager.playSound('burst', soundScale);
        }
    }
}

const BurstFlash = {
    active: [], _pool: [],
    _new() { return {} },
    add(x, y, radius) {
        const instance = this._pool.pop() || this._new();
        instance.x = x; instance.y = y; instance.radius = radius;
        this.active.push(instance);
        return instance;
    },
    returnInstance(instance) { this._pool.push(instance); }
};

function createParticleCollection() {
    const collection = {};
    COLOR_CODES_W_INVIS.forEach(color => { collection[color] = []; });
    return collection;
}

const Star = {
    drawWidth: 3, airDrag: 0.98, airDragHeavy: 0.992, total: 0,
    active: createParticleCollection(), _pool: [], _rejected: {},
    _new() { return {}; },
    add(x, y, color, angle, speed, life, speedOffX, speedOffY) {
        // 星星数量硬上限：超出时返回一个不参与更新的占位对象，吸收调用方设置的字段
        if (this.total >= MAX_STARS) { return this._rejected; }
        const instance = this._pool.pop() || this._new();
        instance.visible = true; instance.heavy = false;
        instance.x = x; instance.y = y;
        instance.prevX = x; instance.prevY = y;
        instance.color = color;
        instance.speedX = Math.sin(angle) * speed + (speedOffX || 0);
        instance.speedY = Math.cos(angle) * speed + (speedOffY || 0);
        instance.life = life; instance.fullLife = life;
        instance.spinAngle = Math.random() * PI_2;
        instance.spinSpeed = 0.8; instance.spinRadius = 0;
        instance.sparkFreq = 0; instance.sparkSpeed = 1;
        instance.sparkTimer = 0; instance.sparkColor = color;
        instance.sparkLife = 750; instance.sparkLifeVariation = 0.25;
        instance.strobe = false;
        this.total++;
        this.active[color].push(instance);
        return instance;
    },
    returnInstance(instance) {
        instance.onDeath && instance.onDeath(instance);
        instance.onDeath = null; instance.secondColor = null;
        instance.transitionTime = 0; instance.colorChanged = false;
        this.total = Math.max(0, this.total - 1);
        this._pool.push(instance);
    }
};

const Spark = {
    drawWidth: 0, airDrag: 0.9, total: 0,
    active: createParticleCollection(), _pool: [], _rejected: {},
    _new() { return {}; },
    add(x, y, color, angle, speed, life) {
        // 火花数量硬上限：到顶后不再新增，等旧火花消亡后再恢复
        if (this.total >= MAX_SPARKS) { return this._rejected; }
        const instance = this._pool.pop() || this._new();
        instance.x = x; instance.y = y;
        instance.prevX = x; instance.prevY = y;
        instance.color = color;
        instance.speedX = Math.sin(angle) * speed;
        instance.speedY = Math.cos(angle) * speed;
        instance.life = life;
        this.total++;
        this.active[color].push(instance);
        return instance;
    },
    returnInstance(instance) {
        this.total = Math.max(0, this.total - 1);
        this._pool.push(instance);
    }
};

// ==========================================
// 本地离线版音频管理器（Web Audio 音效版）
// 旧方案预建 32 个 <audio> 元素，在微信 / iOS 里会和背景音乐争抢媒体通道，
// 容易造成背景音乐偶发卡顿；现在改为一个 AudioContext 解码 8 个短音效后按需播放：
//   - 不占用媒体元素、不打断 <audio> 背景音乐，触发延迟更低
//   - 在点击“开启”的用户手势里 unlock()，之后异步解码，解码完成后即可叠加播放
//   - 不支持 Web Audio 或解码失败时，自动退回按需创建的精简 <audio> 池
// ==========================================
const soundManager = {
    baseURL: 'audio/',
    sources: {
        lift:         { volume: 1,    fileNames: ['lift1.mp3', 'lift2.mp3', 'lift3.mp3'] },
        burst:        { volume: 1,    fileNames: ['burst1.mp3', 'burst2.mp3'] },
        burstSmall:   { volume: 0.25, fileNames: ['burst-sm-1.mp3', 'burst-sm-2.mp3'] },
        crackle:      { volume: 0.2,  fileNames: ['crackle1.mp3'] },
        crackleSmall: { volume: 0.3,  fileNames: ['crackle-sm-1.mp3'] }
    },

    _AudioCtx: window.AudioContext || window.webkitAudioContext,
    _ctx: null,
    _master: null,
    _buffers: {},        // 已解码的音效：文件名 → AudioBuffer
    _loading: {},        // 正在加载 / 解码中的文件
    _failed: {},         // 加载或解码失败的文件（走降级播放）
    _active: [],         // 正在播放的 BufferSource，暂停时统一停止
    _lastPlayed: {},     // 记录上一次播放的文件，避免总是重复同一个
    _fallbackPools: {},  // 降级方案：按需创建的精简 <audio> 池
    _FALLBACK_POOL_SIZE: 2,
    _inited: false,

    init() {
        // 只做初始化标记；真正的 AudioContext 在用户手势里由 unlock() 创建
        this._inited = true;
    },

    // 必须在用户手势中调用（点击“开启”按钮时）
    unlock() {
        this._ensureContext();
        if (this._ctx) {
            if (this._ctx.state === 'suspended') {
                try { this._ctx.resume(); } catch (e) {}
            }
            this._preloadAll();
        }
    },

    _ensureContext() {
        if (this._ctx || !this._AudioCtx) { return; }
        try {
            const ctx = new this._AudioCtx();
            const master = ctx.createGain();
            master.gain.value = 1;
            master.connect(ctx.destination);
            this._ctx = ctx;
            this._master = master;
        } catch (e) {
            this._ctx = null;
            this._master = null;
        }
    },

    _preloadAll() {
        Object.keys(this.sources).forEach(type => {
            this.sources[type].fileNames.forEach(fileName => this._loadBuffer(fileName));
        });
    },

    _loadBuffer(fileName) {
        const ctx = this._ctx;
        if (!ctx || this._buffers[fileName] || this._loading[fileName] || this._failed[fileName]) { return; }
        if (typeof fetch !== 'function') { this._failed[fileName] = true; return; }
        this._loading[fileName] = true;
        fetch(this.baseURL + fileName)
            .then(response => {
                if (!response.ok) { throw new Error('HTTP ' + response.status); }
                return response.arrayBuffer();
            })
            .then(arrayBuffer => new Promise((resolve, reject) => {
                // 同时兼容 Promise 写法与旧版回调写法
                const ret = ctx.decodeAudioData(arrayBuffer, resolve, reject);
                if (ret && typeof ret.then === 'function') { ret.then(resolve, reject); }
            }))
            .then(buffer => {
                delete this._loading[fileName];
                this._buffers[fileName] = buffer;
            })
            .catch(() => {
                delete this._loading[fileName];
                this._failed[fileName] = true;
            });
    },

    _pickFile(type, fileNames) {
        let fileName = fileNames[Math.floor(Math.random() * fileNames.length)];
        if (fileNames.length > 1 && fileName === this._lastPlayed[type]) {
            fileName = fileNames[(fileNames.indexOf(fileName) + 1) % fileNames.length];
        }
        this._lastPlayed[type] = fileName;
        return fileName;
    },

    playSound(type, scale = 1) {
        if (!canPlaySoundSelector()) { return; }
        const source = this.sources[type];
        if (!source) { return; }
        if (!this._inited) { this.init(); }

        const fileName = this._pickFile(type, source.fileNames);
        const volume = Math.min(Math.max(scale * source.volume, 0), 1);
        const rate = Math.max(0.5, simSpeed);

        if (this._ctx) {
            if (this._ctx.state === 'suspended') {
                try { this._ctx.resume(); } catch (e) {}
            }
            const buffer = this._buffers[fileName];
            if (buffer) { this._playBuffer(buffer, volume, rate); return; }
            if (!this._loading[fileName] && !this._failed[fileName]) { this._loadBuffer(fileName); }
            if (!this._failed[fileName]) { return; }   // 仍在解码中：这次先不出声，不抢占媒体通道
        }
        this._playFallback(type, fileName, volume, rate);
    },

    _playBuffer(buffer, volume, rate) {
        const ctx = this._ctx;
        try {
            const active = this._active;
            // 限制同时存在的音源节点数量：极端情况下旧节点没来得及回收时，主动停掉最早的
            while (active.length >= 24) {
                const oldest = active.shift();
                try { oldest.stop(0); } catch (e) {}
                try { oldest.disconnect(); } catch (e) {}
            }
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.playbackRate.value = rate;
            const gain = ctx.createGain();
            gain.gain.value = volume;
            src.connect(gain);
            gain.connect(this._master);
            let cleaned = false;
            function cleanup() {
                if (cleaned) { return; }
                cleaned = true;
                const index = active.indexOf(src);
                if (index >= 0) { active.splice(index, 1); }
                try { src.disconnect(); } catch (e) {}
                try { gain.disconnect(); } catch (e) {}
            }
            active.push(src);
            src.onended = cleanup;
            src.start(0);
            // 部分微信内核 onended 不稳定：按音频时长再兜底回收一次，避免节点长期挂着
            const ms = Math.max(200, (buffer.duration || 1) / Math.max(0.5, rate) * 1000 + 600);
            setTimeout(cleanup, ms);
        } catch (e) { /* 忽略个别内核的播放异常 */ }
    },

    // 降级方案：仅在 Web Audio 不可用或音效解码失败时启用
    _playFallback(type, fileName, volume, rate) {
        let pool = this._fallbackPools[type];
        if (!pool) { pool = this._fallbackPools[type] = []; }
        let item = null;
        for (let i = 0; i < pool.length; i++) {
            if (pool[i].fileName === fileName && (pool[i].audio.paused || pool[i].audio.ended)) { item = pool[i]; break; }
        }
        if (!item && pool.length < this._FALLBACK_POOL_SIZE * 3) {
            const audio = new Audio(this.baseURL + fileName);
            audio.preload = 'auto';
            item = { audio: audio, fileName: fileName };
            pool.push(item);
        }
        if (!item) {
            for (let i = 0; i < pool.length; i++) {
                if (pool[i].fileName === fileName) { item = pool[i]; break; }
            }
        }
        if (!item) { return; }
        const audio = item.audio;
        try { audio.pause(); audio.currentTime = 0; } catch (e) {}
        audio.volume = volume;
        audio.playbackRate = rate;
        const p = audio.play();
        if (p && p.catch) { p.catch(() => {}); }
    },

    pauseAll() {
        for (let i = this._active.length - 1; i >= 0; i--) {
            try { this._active[i].stop(0); } catch (e) {}
        }
        this._active.length = 0;
        Object.keys(this._fallbackPools).forEach(type => {
            this._fallbackPools[type].forEach(item => {
                try { item.audio.pause(); } catch (e) {}
            });
        });
    },

    // 页面切到后台 / 微信被切走时调用：停掉所有音效并挂起 AudioContext，
    // 避免系统回收后台音频线程或 WebView 时把微信一起带崩
    suspend() {
        this.pauseAll();
        if (this._ctx && this._ctx.state === 'running') {
            try { this._ctx.suspend(); } catch (e) {}
        }
    },

    resumeAll() {
        if (this._ctx && this._ctx.state === 'suspended') {
            try { this._ctx.resume(); } catch (e) {}
        }
    }
};

function setLoadingStatus(status) {
    document.querySelector('.loading-init__status').textContent = status;
}

if (IS_HEADER) {
    init();
} else {
    setTimeout(() => {
        init();
    }, 0);
}

// ==========================================
// 切回前台时恢复音频上下文（不再用“静音播放音效”的方式解锁，避免打断背景音乐）
// ==========================================
document.addEventListener('visibilitychange', function () {
    if (document.hidden) { return; }
    if (soundManager._ctx && soundManager._ctx.state === 'suspended') {
        try { soundManager._ctx.resume(); } catch (e) {}
    }
});

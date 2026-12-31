// New Features
// ------------------
// - Proper multitouch support!

// Breaking changes
// ------------------
// - No longer uses preventDefault() in touch handler.
// - <canvas> elements have `touchAction: auto` style applied.

/* 自适应帧率：好手机跑 60fps，性能弱的手机自动跑到 30fps
   ------------------------------------------------------------
   两段式判断：
   1. 启动初判：看 navigator.hardwareConcurrency（CPU 核数）和 navigator.deviceMemory（内存 GB），
      明显偏弱的设备直接以 30fps 起步，避免开头就卡。
   2. 运行时持续评估：每个采样窗口（约 0.5 秒或 30 帧，帧率很低时约 0.8 秒 / 至少 12 帧）统计一次
      「单帧主线程耗时」与「实际帧间隔」：连续 2 个窗口跟不上 60fps 就降到 30fps，
      单次帧间隔 > 42ms 直接降档；30fps 下连续 2 个窗口都有充足余量（单帧耗时 < 8ms 且
      rAF 原生节奏 < 19.5ms），并且过了 4 个窗口的冷却期，才升回 60fps，防止临界设备反复横跳。
   兼容性：window.NewYearPerf 暴露给 sky.js 共用同一档位（烟花主循环与星空层各自取同一目标帧率）。
   自检入口：地址后加 ?perf=1 会在页面左上角显示一块档位自检面板（不带参数不创建任何节点）。 */
const PerfGovernor = (function PerfGovernorFactory(window) {
    'use strict';
    const HIGH_FPS = 60;
    const LOW_FPS = 30;

    const nav = window.navigator || {};
    const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 0;
    const memory = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 0;

    let targetFps = HIGH_FPS;
    let reason = 'static-high';
    if (cores > 0 && cores <= 2) {
        targetFps = LOW_FPS; reason = 'static-cores:' + cores;
    } else if (memory > 0 && memory <= 2) {
        targetFps = LOW_FPS; reason = 'static-memory:' + memory;
    } else if (cores > 0 && cores <= 4 && memory > 0 && memory <= 3) {
        targetFps = LOW_FPS; reason = 'static-cores:' + cores + '/memory:' + memory;
    }

    // 运行时采样参数
    // 采样窗口按「时间 + 帧数」双条件结束：60fps 下约 0.5 秒（30 帧）评估一次；
    // 帧率很低时不到 30 帧也会在约 0.8 秒后评估（至少 12 帧），保证弱机也能快速降档
    const WINDOW_FRAMES = 30;
    const WINDOW_MAX_MS = 800;
    const WINDOW_MIN_FRAMES = 12;
    const BAD_WINDOWS_TO_DOWNGRADE = 2;       // 连续 2 个窗口偏慢 → 60 降到 30
    const SEVERE_INTERVAL = 42;               // 实际帧间隔 > 42ms（不足 24fps）时立即降档，不等第二个窗口
    const GOOD_WINDOWS_TO_UPGRADE = 2;        // 连续 2 个窗口宽裕 → 30 升回 60
    const UPGRADE_COOLDOWN_WINDOWS = 4;       // 降档后冷却窗口数，防止在临界设备上反复横跳
    const HIGH_BAD_INTERVAL = 23.5;           // 60fps 目标下实际帧间隔 > 23.5ms（约 < 43fps）视为跟不上
    const HIGH_BAD_WORK = 13;                 // 单帧主线程耗时 > 13ms 视为跟不上 60fps
    const LOW_GOOD_WORK = 8;                  // 30fps 下单帧耗时 < 8ms 才认为有余量回 60fps
    const LOW_GOOD_RAF = 19.5;                // 30fps 下浏览器自身的 rAF 节奏也要接近 16.7ms，才认为还有余量

    let samples = 0;
    let sumInterval = 0;
    let sumWork = 0;
    let windowStartAt = 0;
    let lastSampleAt = 0;
    // rAF 原生节奏采样（每次 rAF 回调都记，不受档位节流影响）：
    // 弱机在 30fps 档位下若 rAF 本身就已经变慢，说明没有余量升回 60fps
    let rafCount = 0;
    let rafSum = 0;
    let lastRafAt = 0;
    let badWindows = 0;
    let goodWindows = 0;
    let cooldown = 0;
    let switches = 0;
    let lastAvgInterval = 0;
    let lastAvgWork = 0;
    let lastAvgRaf = 0;
    let renderedFrames = 0;          // 已渲染帧总数（供自检面板换算实时帧率）
    let lastSwitch = null;           // 最近一次档位切换：{ from, to, at, why }
    const birthAt = (window.performance && window.performance.now) ? window.performance.now() : 0;

    function nowMs() {
        return (window.performance && window.performance.now) ? window.performance.now() : 0;
    }

    function resetWindow(startAt) {
        samples = 0; sumInterval = 0; sumWork = 0;
        rafCount = 0; rafSum = 0;
        windowStartAt = startAt || 0;
    }
    resetWindow(0);

    function evaluate() {
        const avgInterval = samples ? sumInterval / samples : 0;
        const avgWork = samples ? sumWork / samples : 0;
        const avgRaf = rafCount ? rafSum / rafCount : 0;
        lastAvgInterval = avgInterval;
        lastAvgWork = avgWork;
        lastAvgRaf = avgRaf;

        if (targetFps === HIGH_FPS) {
            const bad = avgInterval > HIGH_BAD_INTERVAL || avgWork > HIGH_BAD_WORK;
            if (bad) {
                badWindows++;
                goodWindows = 0;
                if (badWindows >= BAD_WINDOWS_TO_DOWNGRADE || avgInterval > SEVERE_INTERVAL) {
                    targetFps = LOW_FPS;
                    reason = 'runtime-downgrade';
                    lastSwitch = {
                        from: HIGH_FPS, to: LOW_FPS,
                        at: Math.round((nowMs() - birthAt) / 1000),
                        why: avgInterval > SEVERE_INTERVAL ? '单次帧间隔 ' + Math.round(avgInterval) + 'ms' : '连续偏慢'
                    };
                    badWindows = 0;
                    cooldown = UPGRADE_COOLDOWN_WINDOWS;
                    switches++;
                }
            } else {
                badWindows = 0;
            }
        } else {
            if (cooldown > 0) {
                cooldown--;
                goodWindows = 0;
            } else if (avgWork < LOW_GOOD_WORK && avgRaf > 0 && avgRaf < LOW_GOOD_RAF) {
                goodWindows++;
                if (goodWindows >= GOOD_WINDOWS_TO_UPGRADE) {
                    targetFps = HIGH_FPS;
                    reason = 'runtime-upgrade';
                    lastSwitch = {
                        from: LOW_FPS, to: HIGH_FPS,
                        at: Math.round((nowMs() - birthAt) / 1000),
                        why: '单帧 ' + (Math.round(avgWork * 10) / 10) + 'ms，rAF ' + (Math.round(avgRaf * 10) / 10) + 'ms'
                    };
                    goodWindows = 0;
                    badWindows = 0;
                    switches++;
                }
            } else {
                goodWindows = 0;
            }
        }
    }

    return {
        // 每次 rAF 回调都调用：用于观察浏览器自身的帧节奏是否健康（不受帧率档位节流影响）
        rafTick: function (now) {
            if (lastRafAt) {
                const d = now - lastRafAt;
                if (d > 0) {
                    rafSum += Math.min(d, 500);
                    rafCount++;
                }
            }
            lastRafAt = now;
        },
        // 烟花主循环每渲染一帧调用一次：now 为 rAF 时间戳，workMs 为主线程实际耗时
        sample: function (now, workMs) {
            renderedFrames++;
            if (!lastSampleAt) {
                lastSampleAt = now;
                if (!windowStartAt) { windowStartAt = now; }
                return;
            }
            const interval = now - lastSampleAt;
            lastSampleAt = now;
            if (interval <= 0) { return; }
            // 极长的间隔（如严重卡顿）按 500ms 计入，仍然会推动降档，但不会把均值拉成天文数字
            sumInterval += Math.min(interval, 500);
            sumWork += (workMs > 0 ? workMs : 0);
            samples++;
            const elapsed = now - windowStartAt;
            if (samples >= WINDOW_FRAMES || (samples >= WINDOW_MIN_FRAMES && elapsed >= WINDOW_MAX_MS)) {
                evaluate();
                resetWindow(now);
            }
        },
        // 页面隐藏 / 重新可见时调用，丢弃跨后台的异常采样
        notifyHidden: function () {
            resetWindow(0);
            lastSampleAt = 0;
            lastRafAt = 0;
            badWindows = 0;
            goodWindows = 0;
        },
        getTargetFps: function () { return targetFps; },
        // 当前帧率档位对应的最小渲染间隔（毫秒）：60fps 档取 14.67ms，不会误伤 60Hz 屏幕；
        // 120Hz 等高分屏上同样只按 60fps 绘制，避免无谓翻倍渲染
        getMinInterval: function () {
            return Math.max(0, 1000 / targetFps - 2);
        },
        getStats: function () {
            return {
                targetFps: targetFps,
                reason: reason,
                cores: cores,
                memory: memory,
                switches: switches,
                frames: renderedFrames,
                lastSwitch: lastSwitch ? {
                    from: lastSwitch.from, to: lastSwitch.to,
                    at: lastSwitch.at, why: lastSwitch.why
                } : null,
                avgInterval: Math.round(lastAvgInterval * 10) / 10,
                avgWork: Math.round(lastAvgWork * 10) / 10,
                avgRaf: Math.round(lastAvgRaf * 10) / 10
            };
        }
    };
})(window);
if (window) { window.NewYearPerf = PerfGovernor; }

/* 档位自检面板：在地址后加 ?perf=1 时显示（也兼容 #perf=1、?perf=true，
   以及微信转发后追加 #wechat_redirect 的情况）；
   手机微信里也可以在页面“设置”菜单勾选“帧率自检”随时开关。
   显示内容：当前目标帧率、判定原因及其含义、设备线索（CPU 核数 / 内存）、实时渲染帧率、
             平均帧间隔 / 单帧主线程耗时 / rAF 原生节奏、切换次数与最近一次切换的触发条件。
   未开启时不创建任何 DOM 节点，也不影响点击、长按等交互（面板 pointer-events: none）。 */
(function initPerfHud(window, document) {
    'use strict';
    var perf = window.NewYearPerf;
    if (!perf || !document) { return; }

    /* URL 是否要求显示自检面板：
       - ?perf=1 / ?perf=true / ?perf=on（参数后面跟 & / # / 结尾都算）
       - #perf=1（哈希写法，手动输入方便，也不怕转发时查询参数丢失）
       - 兼容微信转发后追加的 #wechat_redirect 等尾巴 */
    function urlWantsHud() {
        if (!window.location) { return false; }
        var raw = (window.location.search || '') + '&' + (window.location.hash || '');
        return /[?&#]perf=(1|true|on)(?:[&#]|$)/i.test(raw);
    }

    function reasonText(reason, cores, memory) {
        if (reason === 'static-high') { return '性能线索良好，默认 60fps 起步'; }
        if (reason === 'runtime-downgrade') { return '实测跟不上 60fps，已自动降到 30fps'; }
        if (reason === 'runtime-upgrade') { return '实测有余量，已自动升回 60fps'; }
        if (reason.indexOf('static-cores') === 0) {
            if (reason.indexOf('/memory') > 0) {
                return 'CPU 核数偏少 / 内存偏小（' + cores + ' 核 / ' + memory + 'GB），起步 30fps';
            }
            return 'CPU 核数偏少（' + cores + ' 核），起步 30fps';
        }
        if (reason.indexOf('static-memory') === 0) { return '内存偏小（' + memory + 'GB），起步 30fps'; }
        return reason;
    }
    function fmt(v) {
        if (!(v > 0)) { return '采样中'; }
        return (Math.round(v * 10) / 10).toFixed(1) + 'ms';
    }

    function syncCheckbox(on) {
        var cb = document.querySelector ? document.querySelector('.perf-hud-toggle') : null;
        if (cb && cb.checked !== on) { cb.checked = on; }
    }

    var el = null;
    var timer = 0;
    var visible = false;
    var lastFrames = 0;
    var lastAt = 0;

    function build() {
        if (el) { return el; }
        el = document.createElement('div');
        el.id = 'perf-hud';
        el.style.cssText = [
            'position:fixed',
            'left:calc(8px + env(safe-area-inset-left, 0px))',
            'top:calc(8px + env(safe-area-inset-top, 0px))',
            'z-index:2147483000',
            'padding:7px 10px', 'border-radius:8px',
            'background:rgba(4,10,18,0.78)', 'border:1px solid rgba(130,220,255,0.35)',
            'color:#d9f4ff', 'font:13px/1.6 ui-monospace,Menlo,Consolas,monospace',
            'white-space:pre', 'pointer-events:none', 'letter-spacing:0.2px',
            'max-width:calc(100vw - 16px)', 'box-shadow:0 2px 10px rgba(0,0,0,0.35)',
            'text-align:left', 'box-sizing:border-box'
        ].join(';');
        el.textContent = '档位自检加载中…';
        (document.body || document.documentElement).appendChild(el);
        return el;
    }

    function render() {
        if (!el) { return; }
        var st = perf.getStats();
        var now = Date.now();
        var dt = now - lastAt;
        var fps = dt > 0 ? (st.frames - lastFrames) * 1000 / dt : 0;
        lastFrames = st.frames;
        lastAt = now;
        var sw = st.lastSwitch
            ? st.lastSwitch.from + '→' + st.lastSwitch.to + 'fps（第 ' + st.lastSwitch.at + ' 秒，' + st.lastSwitch.why + '）'
            : '无';
        el.textContent = [
            '档位自检 v2（?perf=1）',
            '目标帧率：' + st.targetFps + 'fps',
            '判定原因：' + st.reason,
            '原因说明：' + reasonText(st.reason, st.cores, st.memory),
            '设备线索：CPU ' + (st.cores ? st.cores + ' 核' : '未知') + ' · 内存 ' + (st.memory ? st.memory + 'GB' : '未知'),
            '实测渲染：' + (fps > 0.5 ? fps.toFixed(1) + 'fps' : '—'),
            '帧间隔 ' + fmt(st.avgInterval) + ' ｜ 单帧 ' + fmt(st.avgWork) + ' ｜ rAF ' + fmt(st.avgRaf),
            '切换次数：' + st.switches + ' ｜ 最近切换：' + sw
        ].join('\n');
    }

    function showHud() {
        if (!document.body && !document.documentElement) { return; }
        build();
        syncCheckbox(true);
        if (visible) { return; }
        visible = true;
        var st0 = perf.getStats();
        lastFrames = st0.frames || 0;
        lastAt = Date.now();
        render();                    // 挂载后立刻显示一次，不用等第一个 500ms
        if (timer) { clearInterval(timer); }
        timer = setInterval(render, 500);
    }

    function hideHud() {
        if (el && el.parentNode) { el.parentNode.removeChild(el); }
        el = null;
        if (timer) { clearInterval(timer); timer = 0; }
        visible = false;
        syncCheckbox(false);
    }

    function toggleHud() {
        if (visible) { hideHud(); } else { showHud(); }
        return visible;
    }

    // 对外暴露开关，便于在控制台或“设置”菜单里调用
    perf.showHud = showHud;
    perf.hideHud = hideHud;
    perf.toggleHud = toggleHud;
    perf.isHudVisible = function () { return visible; };
    perf.hudUrlRequested = urlWantsHud;

    function bindToggle() {
        var cb = document.querySelector ? document.querySelector('.perf-hud-toggle') : null;
        if (!cb || cb.__perfBound) { return; }
        cb.__perfBound = true;
        cb.addEventListener('change', function () {
            if (cb.checked) { showHud(); } else { hideHud(); }
        });
    }

    function boot() {
        bindToggle();
        if (urlWantsHud()) { showHud(); }
    }

    if (document.body) { boot(); }
    else if (document.addEventListener) { document.addEventListener('DOMContentLoaded', boot); }
})(window, document);

const Ticker = (function TickerFactory(window) {
    'use strict';
    const Ticker = {};
    // 烟花主循环帧率由 PerfGovernor 统一决定：好设备 60fps，弱设备自动降到 30fps
    const perf = window.NewYearPerf;
    Ticker.addListener = function addListener(callback) {
        if (typeof callback !== 'function') throw ('Ticker.addListener() requires a function reference passed for a callback.');
        listeners.push(callback);
        if (!started) {
            started = true;
            queueFrame();
        }
    };
    let started = false;
    let lastTimestamp = 0;
    let lastRenderedAt = 0;
    let listeners = [];
    function queueFrame() {
        if (window.requestAnimationFrame) {
            requestAnimationFrame(frameHandler);
        } else {
            webkitRequestAnimationFrame(frameHandler);
        }
    }
    function frameHandler(timestamp) {
        // 页面切到后台 / 微信被切走时停止模拟与绘制：
        // iOS 微信在后台继续跑 Canvas 动画容易直接闪退
        if (document.hidden) {
            lastTimestamp = timestamp;
            lastRenderedAt = timestamp;
            if (perf) { perf.notifyHidden(); }
            queueFrame();
            return;
        }
        if (perf) { perf.rafTick(timestamp); }
        // 按当前帧率档位节流：60fps 档每帧渲染（120Hz 屏也按 60fps），30fps 档隔帧渲染。
        // 跳过的帧不累计时间，下一次仍用真实累计间隔推进模拟，运动速度不随帧率变化。
        const minInterval = perf ? perf.getMinInterval() : 0;
        if (minInterval && lastRenderedAt && timestamp - lastRenderedAt < minInterval) {
            queueFrame();
            return;
        }
        let frameTime = timestamp - lastTimestamp;
        lastTimestamp = timestamp;
        lastRenderedAt = timestamp;
        if (frameTime < 0) { frameTime = 17; }
        else if (frameTime > 68) { frameTime = 68; }
        const hasPerf = !!(window.performance && window.performance.now);
        const workStart = hasPerf ? window.performance.now() : 0;
        listeners.forEach(listener => listener.call(window, frameTime, frameTime / 16.6667));
        if (perf) {
            const workMs = hasPerf ? window.performance.now() - workStart : 0;
            perf.sample(timestamp, workMs);
        }
        queueFrame();
    }
    return Ticker;
})(window);

const Stage = (function StageFactory(window, document, Ticker) {
    'use strict';
    let lastTouchTimestamp = 0;

    // 画布分辨率上限：手机上 DPR=3 时两个烟花画布合计约 600 万像素，是微信里卡顿的主要原因之一
    // 微信内置浏览器压得更低（1.25 倍），进一步减少显存占用与填充像素，降低被系统回收闪退的概率；
    // 其他触屏设备 1.5 倍，桌面端最高 2 倍
    const UA = navigator.userAgent || '';
    const IS_WECHAT = /MicroMessenger/i.test(UA);
    const IS_TOUCH_DEVICE = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0)
        || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const MAX_DPR = IS_WECHAT ? 1.25 : (IS_TOUCH_DEVICE ? 1.5 : 2);

    function Stage(canvas) {
        if (typeof canvas === 'string') canvas = document.getElementById(canvas);
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.canvas.style.touchAction = 'none';
        this.speed = 1;
        this.dpr = Stage.disableHighDPI ? 1
            : Math.min((window.devicePixelRatio || 1) / (this.ctx.backingStorePixelRatio || 1), Stage.maxDpr || MAX_DPR);
        this.width = canvas.width;
        this.height = canvas.height;
        this.naturalWidth = this.width * this.dpr;
        this.naturalHeight = this.height * this.dpr;
        if (this.width !== Math.round(this.naturalWidth)) {
            this.canvas.width = Math.round(this.naturalWidth);
            this.canvas.height = Math.round(this.naturalHeight);
            this.canvas.style.width = this.width + 'px';
            this.canvas.style.height = this.height + 'px';
        }
        
        // [已删除] 原作者的反盗版域名检测代码，本地运行不受影响

        Stage.stages.push(this);
        this._listeners = {
            resize: [],
            pointerstart: [],
            pointermove: [],
            pointerend: [],
            lastPointerPos: { x: 0, y: 0 }
        };
    }

    Stage.stages = [];
    Stage.disableHighDPI = false;

    Stage.prototype.addEventListener = function addEventListener(event, handler) {
        try {
            if (event === 'ticker') { Ticker.addListener(handler); } 
            else { this._listeners[event].push(handler); }
        } catch (e) { throw ('Invalid Event') }
    };

    Stage.prototype.dispatchEvent = function dispatchEvent(event, val) {
        const listeners = this._listeners[event];
        if (listeners) { listeners.forEach(listener => listener.call(this, val)); } 
        else { throw ('Invalid Event'); }
    };

    Stage.prototype.resize = function resize(w, h) {
        // 尺寸没有变化时不重设 canvas.width/height，避免无谓地清空画布和重新分配显存
        if (w === this.width && h === this.height && this.canvas.width === Math.round(w * this.dpr)) {
            return;
        }
        this.width = w;
        this.height = h;
        this.naturalWidth = w * this.dpr;
        this.naturalHeight = h * this.dpr;
        this.canvas.width = Math.round(this.naturalWidth);
        this.canvas.height = Math.round(this.naturalHeight);
        this.canvas.style.width = w + 'px';
        this.canvas.style.height = h + 'px';
        this.dispatchEvent('resize');
    };

    Stage.windowToCanvas = function windowToCanvas(canvas, x, y) {
        const bbox = canvas.getBoundingClientRect();
        return {
            x: (x - bbox.left) * (canvas.width / bbox.width),
            y: (y - bbox.top) * (canvas.height / bbox.height)
        };
    };
    
    Stage.mouseHandler = function mouseHandler(evt) {
        if (Date.now() - lastTouchTimestamp < 500) { return; }
        let type = 'start';
        if (evt.type === 'mousemove') { type = 'move'; } 
        else if (evt.type === 'mouseup') { type = 'end'; }
        Stage.stages.forEach(stage => {
            const pos = Stage.windowToCanvas(stage.canvas, evt.clientX, evt.clientY);
            stage.pointerEvent(type, pos.x / stage.dpr, pos.y / stage.dpr);
        });
    };
    
    Stage.touchHandler = function touchHandler(evt) {
        lastTouchTimestamp = Date.now();
        let type = 'start';
        if (evt.type === 'touchmove') { type = 'move'; } 
        else if (evt.type === 'touchend') { type = 'end'; }
        Stage.stages.forEach(stage => {
            for (let touch of Array.from(evt.changedTouches)) {
                let pos;
                if (type !== 'end') {
                    pos = Stage.windowToCanvas(stage.canvas, touch.clientX, touch.clientY);
                    stage._listeners.lastPointerPos = pos;
                    if (type === 'start') stage.pointerEvent('move', pos.x / stage.dpr, pos.y / stage.dpr);
                } else {
                    pos = stage._listeners.lastPointerPos;
                }
                stage.pointerEvent(type, pos.x / stage.dpr, pos.y / stage.dpr);
            }
        });
    };

    Stage.prototype.pointerEvent = function pointerEvent(type, x, y) {
        const evt = { type: type, x: x, y: y };
        evt.onCanvas = (x >= 0 && x <= this.width && y >= 0 && y <= this.height);
        this.dispatchEvent('pointer' + type, evt);
    };

    document.addEventListener('mousedown', Stage.mouseHandler);
    document.addEventListener('mousemove', Stage.mouseHandler);
    document.addEventListener('mouseup', Stage.mouseHandler);
    document.addEventListener('touchstart', Stage.touchHandler);
    document.addEventListener('touchmove', Stage.touchHandler);
    document.addEventListener('touchend', Stage.touchHandler);

    return Stage;
})(window, document, Ticker);
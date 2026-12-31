/* ============================================================
   星空 + 游走小星星 + 真实星座 + 飘雪 + 流星背景
   - 使用独立透明画布，叠在烟花拖尾之上、主火花之下
   - 星星：上半天空更密、大小错落、柔和多色、呼吸闪烁、明暗流动；
          一部分星星会在各自附近小范围游走并忽明忽暗，一部分星星会周期性地淡出消失、再淡入出现
   - 星座：完整十二星座 + 原有经典星座；每次显示 5 个（4 个十二星座 + 1 个经典星座），
          每 40 秒整批切换（新旧两批交叉淡化，错峰隐显），两分钟覆盖全部十二星座；
          虚线每 7 秒一个循环（显示约 4 秒、隐藏约 3 秒）
   - 交互：鼠标碰到或手指触摸时，该星座连线由虚线收拢为实线并高亮，名称淡入显示
   - 星宿：完整二十八宿，按四象分组，每 40 秒轮换展示一宿；名称默认隐藏，
          悬停/触摸时突出并显示，并参与每 40 秒一次的随机强调切换
   - 雪花：由小变大，远慢近快，带自然风摆与景深；每飘雪 1 分钟、停 2 分钟
   - 流星：从屏幕一侧飞入、横贯整屏并从另一侧完整离开，带更长的渐隐彩色尾迹
          和星屑
   - 显隐控制：window.NewYearSky.setStarsHidden(true/false) / toggleStars()
          长按右上角月亮 3 秒，整层星星（含星座、星宿、游走星、流星、飘雪）淡出，再按 3 秒淡入
   - 性能：手机 / 微信内置浏览器下自动降低分辨率（DPR ≤ 1.5）；帧率由 stage.js 的
          PerfGovernor 统一决定——性能好的设备 60fps，性能弱的设备自动降到 30fps
   ============================================================ */
(function () {
    'use strict';

    const canvas = document.getElementById('sky-canvas');
    if (!canvas || !canvas.getContext) { return; }

    const ctx = canvas.getContext('2d');
    const host = canvas.parentElement;
    const TAU = Math.PI * 2;
    const rand = (min, max) => min + Math.random() * (max - min);
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const rgba = (color, alpha) => 'rgba(' + color.r + ',' + color.g + ',' + color.b + ',' + alpha + ')';

    let width = 0;
    let height = 0;
    let dpr = 1;
    let lastTime = 0;
    let lastRenderAt = 0;
    let lastSizeCheck = 0;

    /* 设备与性能策略：手机 / 微信内置浏览器降低星空层分辨率与帧率，把资源留给烟花和音乐 */
    const UA = navigator.userAgent || '';
    const IS_WECHAT = /MicroMessenger/i.test(UA);
    const IS_COARSE = (function () {
        try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; }
    })();
    const IS_LITE_DEVICE = IS_WECHAT || IS_COARSE
        || ('ontouchstart' in window && Math.min(window.innerWidth, window.innerHeight) < 900);
    const MAX_DPR = IS_WECHAT ? 1.25 : (IS_LITE_DEVICE ? 1.5 : 2);
    // 帧率档位由 stage.js 的 PerfGovernor 统一决定（好设备 60fps，弱设备 30fps），
    // 这样烟花主循环和星空层始终跑在同一档位；PerfGovernor 不存在时才退回默认 60fps
    let activeFrameInterval = 1000 / 60;
    function getTargetFrameInterval() {
        var perf = window.NewYearPerf;
        if (perf && typeof perf.getTargetFps === 'function') {
            return 1000 / perf.getTargetFps();
        }
        return 1000 / 60;
    }

    /* 星星层整体显隐：长按月亮 3 秒切换。含普通星星、游走星、星座、星宿、流星与飘雪，隐藏后只留纯净夜空 */
    const STARS_FADE_MS = 700;
    let starsHidden = false;
    let starsFade = 1;              // 1 = 完全显示，0 = 完全隐藏
    let lastHoverTest = 0;

    let stars = [];
    let wanderers = [];
    let constellations = [];
    let snowflakes = [];
    let meteors = [];

    /* 雪花节奏：飘雪 1 分钟，停雪 2 分钟，循环往复 */
    const SNOW_FALL_DURATION = 1 * 60 * 1000;
    const SNOW_PAUSE_DURATION = 2 * 60 * 1000;
    const SNOW_CYCLE_DURATION = SNOW_FALL_DURATION + SNOW_PAUSE_DURATION;
    const SNOW_FADE_OUT = 1500;
    const SNOW_FADE_IN = 1600;
    let snowCycleStart = null;
    let wasSnowing = true;
    let snowVisibility = 1;

    let nextMeteorAt = null;

    /* 星座 / 星宿交互：默认不显示名称；悬停/触摸时高亮；每 40 秒轮换一批星座 */
    const SHOWCASE_INTERVAL = 40 * 1000;
    const SHOWCASE_DURATION = 8 * 1000;
    const SHOWCASE_FIRST_DELAY = 4 * 1000;
    const TOUCH_LINGER = 1600;
    // 星座连线虚线：亮 4 秒 → 隐 3 秒，首尾各用 0.6 秒柔和淡入淡出
    const LINE_VISIBLE_MS = 4000;
    const LINE_HIDDEN_MS = 3000;
    const LINE_FADE_MS = 600;
    // 星座换批过渡：新旧两批交叉淡化——旧批次淡出的同时新批次淡入，
    // 两者在相同位置交叠，中间没有任何“空屏”瞬间；相邻星座再错开一点时间，
    // 形成“有的先显出来、有的还在隐去”的自然层次
    const BATCH_FADE_IN = 2600;       // 新批次每个星座的淡入时长
    const BATCH_FADE_OUT = 2800;      // 旧批次每个星座的淡出时长
    const BATCH_STAGGER = 150;        // 相邻星座的错峰延迟
    const BATCH_OUT_LEAD = 120;       // 旧批次比新批次稍晚一点开始退场
    let showcaseClockStart = null;
    let nextShowcaseAt = 0;
    let showcaseId = null;
    let lastShowcaseId = null;
    let showcaseUntil = 0;
    let showcaseEvents = 0;
    let batchAlpha = 1;               // 当前批次整体可见度（命中检测用，避免点到半透明的星座）
    let incomingStart = -1;           // 当前批次开始淡入的时刻；-1 表示已完全显示
    let outgoing = [];                // 上一批（正在淡出）的星座与星宿
    let outgoingStart = -1;
    let mansionPatternIndex = -1;
    let mansionSlot = null;
    let zodiacDeck = [];
    let zodiacDeckPos = 0;
    let currentZodiacGroup = -1;
    let classicPatternIndex = -1;
    let mouseHoverId = null;
    let touchHoverId = null;
    let activeTouchId = null;
    let touchHoverUntil = 0;
    let lineCycleStart = null;

    /* 轻量自适应降载：持续低帧率时自动减少细碎光效，保证游走和流星顺滑 */
    let averageFrameMs = 1000 / 60;
    let slowFrameCount = 0;
    let lowFxMode = false;

    /* --------------------------------------------------------
       一、星星
       -------------------------------------------------------- */
    // 星空调色板：银白 / 冷蓝只是其中一部分，更多星星带明显色相（蓝、青、绿、黄、橙、红、粉、紫），
    // 让夜空呈现五颜六色的宝石感
    const STAR_COLORS = [
        { r: 255, g: 255, b: 255, weight: 9 },   // 银白
        { r: 214, g: 230, b: 255, weight: 6 },   // 冰蓝白
        { r: 130, g: 195, b: 255, weight: 4 },   // 天蓝
        { r: 110, g: 232, b: 255, weight: 3 },   // 青蓝
        { r: 120, g: 248, b: 220, weight: 2 },   // 青绿
        { r: 168, g: 248, b: 148, weight: 3 },   // 嫩绿
        { r: 236, g: 248, b: 126, weight: 3 },   // 柠檬黄
        { r: 255, g: 224, b: 112, weight: 5 },   // 金黄
        { r: 255, g: 176, b: 92,  weight: 5 },   // 琥珀橙
        { r: 255, g: 132, b: 92,  weight: 3 },   // 橙红
        { r: 255, g: 120, b: 146, weight: 4 },   // 珊瑚红
        { r: 255, g: 128, b: 204, weight: 5 },   // 玫红
        { r: 246, g: 146, b: 255, weight: 5 },   // 紫罗兰
        { r: 184, g: 156, b: 255, weight: 5 },   // 蓝紫
        { r: 255, g: 178, b: 234, weight: 4 },   // 樱花粉
        { r: 148, g: 255, b: 188, weight: 2 }    // 薄荷绿
    ];
    const starColorWeight = STAR_COLORS.reduce((sum, color) => sum + color.weight, 0);

    // 预渲染不同颜色的柔光贴图，避免每一帧重复创建渐变
    function makeGlowSprite(color) {
        const size = 64;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const g = sprite.getContext('2d');
        const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        const rgb = color.r + ',' + color.g + ',' + color.b;
        gradient.addColorStop(0, 'rgba(' + rgb + ',0.95)');
        gradient.addColorStop(0.12, 'rgba(' + rgb + ',0.62)');
        gradient.addColorStop(0.34, 'rgba(' + rgb + ',0.22)');
        gradient.addColorStop(0.66, 'rgba(' + rgb + ',0.055)');
        gradient.addColorStop(1, 'rgba(' + rgb + ',0)');
        g.fillStyle = gradient;
        g.fillRect(0, 0, size, size);
        return sprite;
    }

    // 四芒亮星贴图：亮星用带柔光的星芒代替生硬的十字线
    function makeSparkleSprite(color) {
        const size = 112;
        const half = size / 2;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const g = sprite.getContext('2d');
        const lr = Math.round(color.r + (255 - color.r) * 0.42);
        const lg = Math.round(color.g + (255 - color.g) * 0.42);
        const lb = Math.round(color.b + (255 - color.b) * 0.42);

        g.translate(half, half);
        g.fillStyle = 'rgba(' + lr + ',' + lg + ',' + lb + ',0.96)';
        g.shadowColor = rgba(color, 0.95);
        g.shadowBlur = 6;

        function drawRay(angle, length, halfWidth) {
            g.save();
            g.rotate(angle);
            g.beginPath();
            g.moveTo(0, -length);
            g.quadraticCurveTo(halfWidth * 0.45, -length * 0.22, halfWidth, 0);
            g.quadraticCurveTo(halfWidth * 0.45, length * 0.22, 0, length);
            g.quadraticCurveTo(-halfWidth * 0.45, length * 0.22, -halfWidth, 0);
            g.quadraticCurveTo(-halfWidth * 0.45, -length * 0.22, 0, -length);
            g.closePath();
            g.fill();
            g.restore();
        }

        for (let i = 0; i < 4; i++) { drawRay(i * Math.PI / 2, 42, 3.6); }
        g.globalAlpha = 0.7;
        for (let i = 0; i < 4; i++) { drawRay(Math.PI / 4 + i * Math.PI / 2, 17, 2.1); }
        g.globalAlpha = 1;
        g.beginPath();
        g.arc(0, 0, 5, 0, TAU);
        g.fill();
        return sprite;
    }

    STAR_COLORS.forEach(color => {
        color.rgb = color.r + ',' + color.g + ',' + color.b;
        color.hex = 'rgb(' + color.rgb + ')';
        color.glow = makeGlowSprite(color);
        color.sparkle = makeSparkleSprite(color);
    });

    function pickStarColor() {
        let roll = Math.random() * starColorWeight;
        for (let i = 0; i < STAR_COLORS.length; i++) {
            roll -= STAR_COLORS[i].weight;
            if (roll <= 0) { return STAR_COLORS[i]; }
        }
        return STAR_COLORS[0];
    }

    function createStar(x, y) {
        const sizeRoll = Math.random();
        let radius;
        let baseAlpha;
        if (sizeRoll < 0.5) {
            radius = rand(0.32, 0.68);           // 细碎星尘
            baseAlpha = rand(0.38, 0.78);
        } else if (sizeRoll < 0.8) {
            radius = rand(0.62, 1.02);           // 小星星
            baseAlpha = rand(0.5, 0.86);
        } else if (sizeRoll < 0.94) {
            radius = rand(0.98, 1.42);           // 中等星星
            baseAlpha = rand(0.64, 0.92);
        } else if (sizeRoll < 0.988) {
            radius = rand(1.36, 1.98);           // 明亮大星
            baseAlpha = rand(0.8, 1);
        } else {
            radius = rand(1.95, 2.55);           // 少量醒目的大亮星
            baseAlpha = rand(0.9, 1);
        }

        const color = pickStarColor();
        const haloChance = radius > 1.9 ? 0.92 : radius > 1.3 ? 0.72 : radius > 0.9 ? 0.36 : radius > 0.6 ? 0.12 : 0.03;
        const sparkleChance = radius > 1.9 ? 0.78 : radius > 1.3 ? 0.34 : radius > 0.9 ? 0.04 : 0;

        // 约 20% 的星星会周期性淡出“消失”，过一会儿再淡入“出现”；
        // 其中一部分会换一个位置重新亮相
        const blink = Math.random() < 0.2;
        let blinkFadeIn = 0;
        let blinkHold = 0;
        let blinkFadeOut = 0;
        let blinkPeriod = 0;
        let blinkOffset = 0;
        if (blink) {
            blinkFadeIn = rand(900, 1600);
            blinkHold = rand(2600, 7800);
            blinkFadeOut = rand(900, 1600);
            blinkPeriod = blinkFadeIn + blinkHold + blinkFadeOut + rand(1800, 4200);
            blinkOffset = rand(0, blinkPeriod);
        }

        // 一部分星星会沿着缓慢的椭圆轨迹“散步”，其余只做极轻微的漂浮
        const moveRoll = Math.random();
        const viewSpan = Math.max(width, height);
        let driftAmp;
        let driftSpeed;
        let yRatio;
        let secondaryAmp;
        if (moveRoll < 0.18) {
            driftAmp = clamp(viewSpan * rand(0.008, 0.016), 5, 26);
            driftSpeed = rand(0.00005, 0.0001);
            yRatio = rand(0.35, 0.72);
            secondaryAmp = rand(0.14, 0.24);
        } else if (moveRoll < 0.34) {
            driftAmp = rand(2.4, 6.2);
            driftSpeed = rand(0.00008, 0.00017);
            yRatio = rand(0.35, 0.8);
            secondaryAmp = rand(0.16, 0.3);
        } else {
            driftAmp = rand(0.4, 1.9);
            driftSpeed = rand(0.00008, 0.00022);
            yRatio = rand(0.35, 0.8);
            secondaryAmp = rand(0.15, 0.3);
        }

        return {
            x: x,
            y: y,
            radius: radius,
            color: color,
            alpha: baseAlpha,
            // 呼吸明暗：周期约 3～16 秒，每颗星节奏不同
            breatheSpeed: rand(0.00038, 0.00185),
            breathePhase: rand(0, TAU),
            // 细闪：让星点更有生命感
            shimmerSpeed: rand(0.0014, 0.0036),
            shimmerPhase: rand(0, TAU),
            // 光波：从天空一侧向另一侧流动的明暗变化
            waveLag: x * 0.0027 + y * 0.0044,
            waveDrift: rand(0.0002, 0.00036),
            wavePhase: rand(0, TAU),
            // 缓慢走动 / 漂浮
            driftAmp: driftAmp,
            driftSpeed: driftSpeed,
            driftPhase: rand(0, TAU),
            driftRatio: yRatio,
            driftSecondary: secondaryAmp,
            halo: Math.random() < haloChance,
            haloSize: radius * rand(8, 13),
            haloAlpha: rand(0.22, 0.4),
            sparkle: Math.random() < sparkleChance,
            sparkleSize: radius * rand(10, 15),
            sparkleAlpha: rand(0.46, 0.7),
            sparkleRot: rand(-0.35, 0.35),
            sparkleWobble: rand(0.04, 0.08),
            sparkleWobbleSpeed: rand(0.00016, 0.0003),
            blink: blink,
            blinkFadeIn: blinkFadeIn,
            blinkHold: blinkHold,
            blinkFadeOut: blinkFadeOut,
            blinkPeriod: blinkPeriod,
            blinkOffset: blinkOffset,
            blinkRelocate: blink && Math.random() < 0.58,
            hiddenByBlink: false
        };
    }

    // 生成一个偏向天空上半部分的随机位置（闪烁后“换位置重新出现”时也用它）
    function randomSkyPosition() {
        let x;
        let y;
        if (Math.random() < 0.24) {
            // 约两成多星星聚在上半天空一条较宽、较淡的银河光带里，让画面更有层次
            const along = rand(-0.08, 1.08);
            x = along * width;
            const bandCenter = (0.025 + along * 0.4) * height;
            const scatter = (Math.random() + Math.random() + Math.random() - 1.5) * height * 0.14;
            y = clamp(bandCenter + scatter, 0, height * 0.8);
        } else {
            // 整体明显偏向天空上半部分：越高越密，下半部分逐渐稀疏
            x = rand(0, width);
            y = height * Math.pow(Math.random(), 1.85);
        }
        return { x: clamp(x, 0, width), y: clamp(y, 0, height) };
    }

    function buildStars() {
        const area = width * height;
        // 增加不参与星座连线的“无用”装饰星数量，让夜空更饱满
        const count = Math.round(clamp(area / 1500, 260, 1100));
        stars = [];

        for (let i = 0; i < count; i++) {
            const position = randomSkyPosition();
            stars.push(createStar(position.x, position.y));
        }
    }

    // 闪烁星星的明暗包络：淡入 → 常亮 → 淡出 → 完全消失 → 下一轮重新淡入
    function starBlinkEnvelope(star, time) {
        if (!star.blink) { return 1; }
        const cyclePos = ((time + star.blinkOffset) % star.blinkPeriod + star.blinkPeriod) % star.blinkPeriod;
        if (cyclePos < star.blinkFadeIn) { return cyclePos / star.blinkFadeIn; }
        const holdEnd = star.blinkFadeIn + star.blinkHold;
        if (cyclePos < holdEnd) { return 1; }
        const fadeEnd = holdEnd + star.blinkFadeOut;
        if (cyclePos < fadeEnd) { return 1 - (cyclePos - holdEnd) / star.blinkFadeOut; }
        return 0;
    }

    function drawStars(time) {
        for (let i = 0; i < stars.length; i++) {
            const star = stars[i];
            // 低帧率模式下跳掉约一半极细星尘，保留主要星星、游走和呼吸效果
            if (lowFxMode && star.radius < 0.56 && (i & 1) === 1) { continue; }

            // 周期消失 / 出现：完全隐藏期间直接跳过绘制
            let blinkEnv = 1;
            if (star.blink) {
                blinkEnv = starBlinkEnvelope(star, time);
                if (blinkEnv <= 0.002) {
                    star.hiddenByBlink = true;
                    continue;
                }
                if (star.hiddenByBlink) {
                    star.hiddenByBlink = false;
                    if (star.blinkRelocate) {
                        const nextPos = randomSkyPosition();
                        star.x = nextPos.x;
                        star.y = nextPos.y;
                        star.waveLag = star.x * 0.0027 + star.y * 0.0044;
                    }
                }
            }
            const birthScale = 0.72 + 0.28 * blinkEnv;

            let x = star.x + Math.sin(time * star.driftSpeed + star.driftPhase) * star.driftAmp;
            x += Math.sin(time * star.driftSpeed * 0.47 + star.driftPhase * 1.9) * star.driftAmp * star.driftSecondary;
            let y = star.y + Math.cos(time * star.driftSpeed * 0.83 + star.driftPhase * 1.4) * star.driftAmp * star.driftRatio;
            y += Math.sin(time * star.driftSpeed * 0.39 + star.driftPhase * 0.7) * star.driftAmp * 0.12;

            // 呼吸：每颗星按自己的节奏一明一暗
            const breathe = 0.5 + 0.5 * Math.sin(time * star.breatheSpeed + star.breathePhase);
            // 细闪：叠加一层更快的小幅闪烁
            const shimmer = 0.5 + 0.5 * Math.sin(time * star.shimmerSpeed + star.shimmerPhase);
            // 流动：一个斜向推进的缓慢光波，同时带轻微弯曲变化
            const waveAngle = time * 0.00082 - star.waveLag
                + 0.38 * Math.sin(time * star.waveDrift + star.wavePhase + star.x * 0.0012);
            const flow = 0.5 + 0.5 * Math.sin(waveAngle);

            const pulse = 0.26 + breathe * 0.5 + shimmer * 0.1 + flow * 0.36;
            const alpha = clamp(star.alpha * pulse * blinkEnv, 0, 1);
            if (alpha < 0.012) { continue; }

            if (star.halo && (!lowFxMode || star.radius > 0.95)) {
                const haloSize = star.haloSize * (0.9 + breathe * 0.2) * birthScale;
                ctx.globalAlpha = clamp(alpha * star.haloAlpha * starsFade, 0, 1);
                ctx.drawImage(star.color.glow, x - haloSize / 2, y - haloSize / 2, haloSize, haloSize);
            }

            if (star.sparkle && !lowFxMode) {
                const sparkleSize = star.sparkleSize * (0.78 + breathe * 0.42) * birthScale;
                const rotation = star.sparkleRot + Math.sin(time * star.sparkleWobbleSpeed + star.breathePhase) * star.sparkleWobble;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(rotation);
                ctx.globalAlpha = clamp(alpha * star.sparkleAlpha * starsFade, 0, 1);
                ctx.drawImage(star.color.sparkle, -sparkleSize / 2, -sparkleSize / 2, sparkleSize, sparkleSize);
                ctx.restore();
            }

            ctx.globalAlpha = clamp(alpha * starsFade, 0, 1);
            ctx.fillStyle = star.color.hex;
            ctx.beginPath();
            ctx.arc(x, y, Math.max(0.22, star.radius * birthScale), 0, TAU);
            ctx.fill();

            // 大亮星中心加一点白热高光，像真正的宝石一样通透
            if (star.radius > 1.85) {
                ctx.globalAlpha = clamp(alpha * 0.62 * starsFade, 0, 1);
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(x, y, Math.max(0.2, star.radius * birthScale * 0.36), 0, TAU);
                ctx.fill();
            }
        }
    }

    /* --------------------------------------------------------
       一（续）、在各自附近小范围游走、会呼吸的小星星
       -------------------------------------------------------- */
    function createWanderer() {
        const scale = clamp(width / 1440, 0.62, 1.25);
        const orbitX = rand(14, 34) * scale;
        const orbitY = rand(9, 24) * scale;
        const marginX = orbitX * 1.4 + 8;
        const marginY = orbitY * 1.4 + 8;
        const freqA = rand(0.0003, 0.00052);        // 主节奏：约 12～21 秒绕一圈
        const radius = rand(0.74, 1.28) * clamp(scale, 0.9, 1.08);

        return {
            // 以 homeX / homeY 为中心，只在周围几十像素内慢悠悠地转悠
            homeX: rand(marginX, Math.max(marginX + 1, width - marginX)),
            homeY: clamp(height * (0.045 + 0.56 * Math.pow(Math.random(), 1.2)), marginY, Math.max(marginY + 1, height * 0.72 - marginY)),
            orbitX: orbitX,
            orbitY: orbitY,
            freqA: freqA,
            freqB: freqA * rand(1.65, 2.15),          // 第二层节奏让轨迹不那么规整
            phaseA: rand(0, TAU),
            phaseB: rand(0, TAU),
            phaseC: rand(0, TAU),
            phaseD: rand(0, TAU),
            yRatio: rand(0.72, 0.94),
            radius: radius,
            color: pickStarColor(),
            alpha: rand(0.8, 0.97),
            // 游走时明显但不刺眼的忽明忽暗呼吸
            breatheSpeed: rand(0.00065, 0.00155),
            breathePhase: rand(0, TAU),
            shimmerSpeed: rand(0.0016, 0.003),
            shimmerPhase: rand(0, TAU),
            haloSize: radius * rand(9, 12),
            haloAlpha: rand(0.34, 0.5),
            trailCount: Math.random() < 0.5 ? 2 : 1,
            trailGap: rand(5.5, 8.5),
            lastUx: 1,
            lastUy: 0
        };
    }

    function buildWanderers() {
        // 多安排一些游走的小星星，但只占整片星空的一小部分
        const count = Math.round(clamp(width * height / 42000, 14, 32));
        wanderers = [];
        for (let i = 0; i < count; i++) { wanderers.push(createWanderer()); }
    }

    function drawWanderers(time) {
        for (let i = 0; i < wanderers.length; i++) {
            const w = wanderers[i];

            const angleA = time * w.freqA + w.phaseA;
            const angleB = time * w.freqB + w.phaseB;
            const x = w.homeX + w.orbitX * (Math.sin(angleA) + 0.3 * Math.sin(angleB));
            const y = w.homeY + w.orbitY * (
                Math.cos(time * w.freqA * 0.86 + w.phaseC) * w.yRatio
                + 0.32 * Math.sin(angleB * 0.82 + w.phaseD)
            );

            // 当前运动方向，用来把一两颗小星尘留在身后
            const vx = w.orbitX * (Math.cos(angleA) * w.freqA + 0.3 * Math.cos(angleB) * w.freqB);
            const vy = w.orbitY * (
                -Math.sin(time * w.freqA * 0.86 + w.phaseC) * w.freqA * 0.86 * w.yRatio
                + 0.32 * Math.cos(angleB * 0.82 + w.phaseD) * w.freqB * 0.82
            );
            const speedMag = Math.sqrt(vx * vx + vy * vy);
            if (speedMag > 0.00012) {
                w.lastUx = vx / speedMag;
                w.lastUy = vy / speedMag;
            }
            const ux = w.lastUx;
            const uy = w.lastUy;

            const breathe = 0.5 + 0.5 * Math.sin(time * w.breatheSpeed + w.breathePhase);
            const shimmer = 0.5 + 0.5 * Math.sin(time * w.shimmerSpeed + w.shimmerPhase);
            const flow = 0.5 + 0.5 * Math.sin(time * 0.00082 - x * 0.0027 - y * 0.0044 + 0.5 * Math.sin(time * 0.00025 + w.breathePhase));
            // 从约三成亮度到满亮之间起伏，呼吸时头和光晕一起变亮、变大
            const alpha = clamp(w.alpha * (0.3 + 0.52 * breathe + 0.1 * shimmer + 0.12 * flow), 0, 1);

            if (!lowFxMode) {
                for (let g = w.trailCount; g >= 1; g--) {
                    const dist = g * w.trailGap * (0.9 + 0.25 * breathe);
                    const gx = x - ux * dist;
                    const gy = y - uy * dist;
                    const ghostAlpha = alpha * (0.17 - g * 0.04);
                    const ghostSize = w.radius * (5.6 - g * 0.75);
                    ctx.globalAlpha = clamp(ghostAlpha * starsFade, 0, 1);
                    ctx.drawImage(w.color.glow, gx - ghostSize / 2, gy - ghostSize / 2, ghostSize, ghostSize);
                    ctx.globalAlpha = clamp(ghostAlpha * 1.55 * starsFade, 0, 1);
                    ctx.fillStyle = w.color.hex;
                    ctx.beginPath();
                    ctx.arc(gx, gy, Math.max(0.26, w.radius * (0.54 - g * 0.08)), 0, TAU);
                    ctx.fill();
                }
            }

            const coreRadius = w.radius * (0.9 + 0.1 * breathe);
            const haloSize = w.haloSize * (0.82 + 0.3 * breathe);
            ctx.globalAlpha = clamp(alpha * w.haloAlpha * starsFade, 0, 1);
            ctx.drawImage(w.color.glow, x - haloSize / 2, y - haloSize / 2, haloSize, haloSize);

            ctx.globalAlpha = clamp(alpha * starsFade, 0, 1);
            ctx.fillStyle = w.color.hex;
            ctx.beginPath();
            ctx.arc(x, y, coreRadius, 0, TAU);
            ctx.fill();

            ctx.globalAlpha = clamp(alpha * 0.62 * starsFade, 0, 1);
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(x, y, coreRadius * 0.36, 0, TAU);
            ctx.fill();
        }
    }

    /* --------------------------------------------------------
       一（续）、真实星座：十二星座（每次 4 个）+ 经典星座（每次 1 个）+ 二十八宿轮换位
       -------------------------------------------------------- */
    // 精确星图数据由 js/sky-patterns.js 根据真实星表生成（赤经赤纬切平面投影）
    const SKY_PATTERN_DATA = window.SKY_PATTERNS || { classic: [], zodiac: [], mansions: [] };
    const CONSTELLATION_PATTERNS = SKY_PATTERN_DATA.classic;
    const ZODIAC_PATTERNS = SKY_PATTERN_DATA.zodiac;
    const MANSION_PATTERNS = SKY_PATTERN_DATA.mansions;

    const ZODIAC_GROUPS = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]];
    // 原有经典星座轮换池（排除同时属于十二星座的狮子座，避免重复）
    const CLASSIC_POOL = [0, 1, 2, 3, 4, 5, 6];

    CONSTELLATION_PATTERNS.concat(ZODIAC_PATTERNS, MANSION_PATTERNS).forEach(pattern => {
        pattern.stars.forEach(star => {
            const color = { r: star.rgb[0], g: star.rgb[1], b: star.rgb[2] };
            color.rgb = star.rgb.join(',');
            color.hex = 'rgb(' + color.rgb + ')';
            color.glow = makeGlowSprite(color);
            star.color = color;
        });
    });

    function addConstellation(pattern, centerX, topY, maxSize, starBoost) {
        // 真实星图数据按最长边归一化：图案的实际宽高比由真实赤经赤纬决定，绝不再拉伸变形
        const scale = clamp(maxSize / 175, 0.88, 1.4) * (starBoost || 1);
        const widthRatio = pattern.widthRatio != null ? pattern.widthRatio : 1;
        const heightRatio = pattern.heightRatio != null ? pattern.heightRatio : (pattern.aspect || 0.8);
        const drawWidth = maxSize * widthRatio;
        const drawHeight = maxSize * heightRatio;
        const x = centerX - drawWidth / 2;
        const y = topY;
        return {
            name: pattern.name,
            x: x,
            y: y,
            size: maxSize,
            width: drawWidth,
            height: drawHeight,
            aspect: drawWidth > 0 ? drawHeight / drawWidth : 1,
            lines: pattern.lines,
            linePhase: rand(0, TAU),
            highlight: 0,
            stars: pattern.stars.map(star => ({
                x: x + star.x * maxSize,
                y: y + star.y * maxSize,
                radius: star.radius * scale,
                color: star.color,
                alpha: clamp(0.72 + star.radius * 0.12, 0.8, 1),
                haloSize: star.radius * scale * rand(8.5, 12),
                haloAlpha: rand(0.24, 0.4),
                twinkleSpeed: rand(0.00045, 0.00095),
                phase: rand(0, TAU)
            }))
        };
    }

    function shuffleDeck(deck) {
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const temp = deck[i]; deck[i] = deck[j]; deck[j] = temp;
        }
    }

    // 三组十二星座轮换：每组 4 个，每两分钟（3 组 × 40 秒）必定全部出现一次，组内顺序随机
    function prepareNextZodiacGroup() {
        if (!zodiacDeck.length) {
            zodiacDeck = [0, 1, 2];
            shuffleDeck(zodiacDeck);
            zodiacDeckPos = 0;
        }
        if (zodiacDeckPos >= zodiacDeck.length) {
            const previousGroup = currentZodiacGroup;
            const deck = [0, 1, 2];
            shuffleDeck(deck);
            if (deck[0] === previousGroup) { const temp = deck[0]; deck[0] = deck[1]; deck[1] = temp; }
            zodiacDeck = deck;
            zodiacDeckPos = 0;
        }
        currentZodiacGroup = zodiacDeck[zodiacDeckPos++];
    }

    function pickDifferentFromPool(pool, current) {
        if (pool.length <= 1) { return pool[0]; }
        let next;
        do { next = pool[Math.floor(Math.random() * pool.length)]; } while (next === current);
        return next;
    }

    function constellationSlots() {
        const portrait = width / height < 1.18;
        if (!portrait) {
            return [
                { cx: width * 0.155, top: height * 0.065, max: clamp(width * 0.17, 180, 260) },
                { cx: width * 0.455, top: height * 0.06, max: clamp(width * 0.155, 155, 230) },
                { cx: width * 0.635, top: height * 0.065, max: clamp(width * 0.14, 140, 210) },
                { cx: width * 0.14, top: height * 0.42, max: clamp(width * 0.13, 125, 195) },
                { cx: width * 0.79, top: height * 0.35, max: clamp(width * 0.15, 145, 225) }
            ];
        }
        return [
            { cx: width * 0.26, top: height * 0.06, max: clamp(width * 0.42, 130, 180) },
            { cx: width * 0.81, top: height * 0.19, max: clamp(width * 0.32, 110, 145) },
            { cx: width * 0.18, top: height * 0.35, max: clamp(width * 0.27, 98, 135) },
            { cx: width * 0.80, top: height * 0.41, max: clamp(width * 0.28, 100, 140) },
            { cx: width * 0.16, top: height * 0.54, max: clamp(width * 0.26, 95, 130) }
        ];
    }

    function buildConstellations() {
        if (currentZodiacGroup < 0) { prepareNextZodiacGroup(); }
        if (classicPatternIndex < 0) {
            classicPatternIndex = CLASSIC_POOL[Math.floor(Math.random() * CLASSIC_POOL.length)];
        }
        if (mansionPatternIndex < 0 || mansionPatternIndex >= MANSION_PATTERNS.length) {
            mansionPatternIndex = Math.floor(Math.random() * MANSION_PATTERNS.length);
        }

        const slots = constellationSlots();
        const group = ZODIAC_GROUPS[currentZodiacGroup];
        const built = [];

        // 4 个十二星座
        for (let i = 0; i < 4; i++) {
            const patternIndex = group[i];
            const slot = slots[i];
            const item = addConstellation(ZODIAC_PATTERNS[patternIndex], slot.cx, slot.top, slot.max);
            item.id = 'z' + patternIndex;
            built.push(item);
        }
        // 第 5 个位置保留给一个原有经典星座，每 40 秒随机换一个
        const classicSlot = slots[4];
        const classic = addConstellation(CONSTELLATION_PATTERNS[classicPatternIndex], classicSlot.cx, classicSlot.top, classicSlot.max);
        classic.id = 'k' + classicPatternIndex;
        built.push(classic);
        constellations = built;

        // 二十八宿轮换位：画面下方中央安静展示一宿，名称同样默认隐藏
        createMansionSlot();
    }

    // 每 40 秒切换：换到下一组十二星座 + 换一个经典星座 + 换一宿
    function switchConstellationBatch() {
        prepareNextZodiacGroup();
        classicPatternIndex = pickDifferentFromPool(CLASSIC_POOL, classicPatternIndex);
        if (MANSION_PATTERNS.length > 1) {
            let next = Math.floor(Math.random() * MANSION_PATTERNS.length);
            if (next === mansionPatternIndex) {
                next = (next + 1 + Math.floor(Math.random() * (MANSION_PATTERNS.length - 1))) % MANSION_PATTERNS.length;
            }
            mansionPatternIndex = next;
        }
        mouseHoverId = null;
        touchHoverId = null;
        buildConstellations();
    }

    function createMansionSlot() {
        const pattern = MANSION_PATTERNS[mansionPatternIndex];
        const landscape = width / height >= 1.18;
        // 星宿比之前明显放大：电脑约 130～190px、竖屏手机约 140～185px 的星图尺度
        const maxSize = landscape ? clamp(width * 0.115, 130, 190) : clamp(width * 0.42, 140, 185);
        const centerX = landscape ? width * 0.385 : width * 0.60;
        const topY = landscape ? height * 0.43 : height * 0.61;
        const slot = addConstellation(pattern, centerX, topY, maxSize, 1.12);
        slot.id = 'm';
        slot.isMansion = true;
        slot.patternIndex = mansionPatternIndex;
        slot.group = pattern.group;
        slot.displayName = pattern.name + ' · ' + pattern.group;
        mansionSlot = slot;
    }

    function allSkyPatterns() {
        return mansionSlot ? constellations.concat(mansionSlot) : constellations;
    }

    function smoothStep(value) {
        const t = clamp(value, 0, 1);
        return t * t * (3 - 2 * t);
    }

    // 在当前批次里随机挑一个与上次不同的星座或星宿作为高亮对象
    function chooseShowcase(time) {
        const pool = constellations.map(c => c.id);
        pool.push('m');
        const candidates = lastShowcaseId === null ? pool : pool.filter(id => id !== lastShowcaseId);
        showcaseId = candidates[Math.floor(Math.random() * candidates.length)];
        lastShowcaseId = showcaseId;
        showcaseUntil = time + SHOWCASE_DURATION;
    }

    /* 星座换批：把“旧的淡出 → 空档 → 新的淡入”改成“新旧交叉淡化”
       - 旧批次整组保留在 outgoing 里继续参与绘制，按顺序错开慢慢淡出
       - 新批次同一时刻就生成并开始淡入，与旧批次在同一位置交叠
       - 因此画面中始终有星座可见：有的已显出大半，有的还没完全隐去，切换无痕迹 */
    function resetBatchTransition() {
        incomingStart = -1;
        outgoing = [];
        outgoingStart = -1;
        batchAlpha = 1;
    }

    function beginBatchCrossfade(time) {
        outgoing = allSkyPatterns();   // 留存旧批次的引用（位置、星点、连线都不变）
        outgoingStart = time;
        incomingStart = time;
        batchAlpha = 0;

        mouseHoverId = null;
        touchHoverId = null;
        switchConstellationBatch();    // 立即生成新一批：下一组十二星座 + 新经典星座 + 新星宿
        chooseShowcase(time);
    }

    function updateBatchState(time) {
        if (incomingStart >= 0) {
            const totalIn = BATCH_FADE_IN + BATCH_STAGGER * 5;
            if (time - incomingStart >= totalIn) {
                incomingStart = -1;
                batchAlpha = 1;
            } else {
                // overall 进度用于命中检测的阈值（单个星座的可见度见 batchItemAlpha）
                batchAlpha = smoothStep(clamp((time - incomingStart) / BATCH_FADE_IN, 0, 1));
            }
        } else {
            batchAlpha = 1;
        }

        if (outgoing.length) {
            const totalOut = BATCH_OUT_LEAD + BATCH_FADE_OUT + BATCH_STAGGER * 5;
            if (time - outgoingStart >= totalOut) {
                outgoing = [];
                outgoingStart = -1;
            }
        }
    }

    // 单个星座此帧的可见度：新批次错峰淡入，旧批次错峰淡出
    function batchItemAlpha(time, index, isOutgoing) {
        if (isOutgoing) {
            const p = clamp((time - outgoingStart - BATCH_OUT_LEAD - index * BATCH_STAGGER) / BATCH_FADE_OUT, 0, 1);
            return 1 - smoothStep(p);
        }
        if (incomingStart < 0) { return 1; }
        const p = clamp((time - incomingStart - index * BATCH_STAGGER) / BATCH_FADE_IN, 0, 1);
        return smoothStep(p);
    }

    function drawConstellations(time, dt) {
        if (!constellations.length) { return; }

        // 手指抬起后名称短暂保留，方便看清；超时后恢复默认隐藏
        if (activeTouchId === null && touchHoverId !== null && time >= touchHoverUntil) {
            touchHoverId = null;
        }

        // 每 40 秒开始一轮星座轮换：旧的错峰淡出、新的同时错峰淡入（交叉淡化，无空档），
        // 并随机强调一个不同于上次的星座或星宿约 8 秒
        if (showcaseClockStart === null) {
            showcaseClockStart = time;
            nextShowcaseAt = time + SHOWCASE_FIRST_DELAY;
        }
        if (time >= nextShowcaseAt) {
            if (showcaseEvents === 0) {
                // 第一次只做随机高亮，保留页面初始这一批星座和星宿
                chooseShowcase(time);
            } else if (incomingStart < 0) {
                // 之后每 40 秒：新旧两批交叉淡化，旧星座还没完全消失时新星座已经在显现
                beginBatchCrossfade(time);
            }
            nextShowcaseAt = time + SHOWCASE_INTERVAL;
            showcaseEvents++;
        }
        updateBatchState(time);

        const hoveredId = mouseHoverId !== null ? mouseHoverId : touchHoverId;
        const featuredId = hoveredId !== null
            ? hoveredId
            : (time < showcaseUntil ? showcaseId : null);

        // 星座虚线节奏：显示约 4 秒 → 隐藏约 3 秒，循环往复（选中时始终可见）
        if (lineCycleStart === null) { lineCycleStart = time; }
        const lineCycle = LINE_VISIBLE_MS + LINE_HIDDEN_MS;
        let linePos = (time - lineCycleStart) % lineCycle;
        if (linePos < 0) { linePos += lineCycle; }
        let lineBlink;
        if (linePos < LINE_VISIBLE_MS) {
            lineBlink = linePos < LINE_FADE_MS ? linePos / LINE_FADE_MS : 1;
        } else {
            const hidePos = linePos - LINE_VISIBLE_MS;
            lineBlink = hidePos < LINE_FADE_MS ? 1 - hidePos / LINE_FADE_MS : 0;
        }

        const labelSize = clamp(width * 0.0095, 10.5, 14.5);
        const ease = dt > 0 ? Math.min(1, dt / 170) : 0.2;
        ctx.save();
        const currentItems = allSkyPatterns();
        const outItems = outgoing;
        const totalItems = currentItems.length + outItems.length;

        for (let k = 0; k < totalItems; k++) {
            const isOutgoing = k >= currentItems.length;
            const localIndex = isOutgoing ? k - currentItems.length : k;
            const c = isOutgoing ? outItems[localIndex] : currentItems[localIndex];
            // 本帧这个星座自己的可见度：新批次错峰淡入，旧批次错峰淡出，两者同时出现在画面上
            const itemAlpha = batchItemAlpha(time, localIndex, isOutgoing);
            if (itemAlpha <= 0.004) { continue; }

            // 旧批次不再接受高亮，让它在淡出时慢慢恢复普通亮度
            const targetHighlight = (!isOutgoing && c.id === featuredId) ? 1 : 0;
            c.highlight += (targetHighlight - c.highlight) * ease;
            if (Math.abs(c.highlight - targetHighlight) < 0.002) { c.highlight = targetHighlight; }
            const hl = clamp(c.highlight, 0, 1);
            const flow = 0.5 + 0.5 * Math.sin(time * 0.00082 - c.x * 0.002 + c.linePhase);

            // 默认是循环明灭的虚线；被鼠标/手指碰到或自动高亮时，间隙收拢成实线
            const lineVisibility = Math.max(lineBlink, hl);
            if (itemAlpha > 0.006 && lineVisibility > 0.012) {
                ctx.globalAlpha = 1;
                ctx.lineWidth = clamp(c.size * 0.0042, 0.55, 1.05) * (1 + hl * 0.75);
                ctx.lineCap = 'round';
                const dash = clamp(c.size * 0.032, 2.5, 6.5) * (1 + hl * 0.25);
                const gap = clamp(c.size * 0.038, 3, 7.5) * Math.max(0, 1 - hl * 1.02);
                if (hl >= 0.97) { ctx.setLineDash([]); }
                else { ctx.setLineDash([dash, Math.max(0.6, gap)]); }
                const lineR = Math.round(168 + hl * 48);
                const lineG = Math.round(198 + hl * 32);
                const lineAlpha = ((0.11 + flow * 0.035) * lineBlink + hl * 0.5) * itemAlpha * starsFade;
                ctx.strokeStyle = 'rgba(' + lineR + ',' + lineG + ',255,' + lineAlpha.toFixed(3) + ')';
                ctx.beginPath();
                for (let j = 0; j < c.lines.length; j++) {
                    const from = c.stars[c.lines[j][0]];
                    const to = c.stars[c.lines[j][1]];
                    ctx.moveTo(from.x, from.y);
                    ctx.lineTo(to.x, to.y);
                }
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // 星座 / 星宿里的每一颗真实亮星
            for (let j = 0; j < c.stars.length; j++) {
                const star = c.stars[j];
                const breathe = 0.5 + 0.5 * Math.sin(time * star.twinkleSpeed + star.phase);
                const alpha = clamp(star.alpha * (0.55 + 0.28 * breathe + 0.1 * flow + hl * 0.15) * itemAlpha, 0, 1);
                const haloSize = star.haloSize * (0.9 + breathe * 0.2) * (1 + hl * 0.55);
                ctx.globalAlpha = clamp(alpha * star.haloAlpha * (1 + hl * 0.9) * starsFade, 0, 1);
                ctx.drawImage(star.color.glow, star.x - haloSize / 2, star.y - haloSize / 2, haloSize, haloSize);

                ctx.globalAlpha = clamp(alpha * starsFade, 0, 1);
                ctx.fillStyle = star.color.hex;
                ctx.beginPath();
                ctx.arc(star.x, star.y, star.radius * (1 + hl * 0.28), 0, TAU);
                ctx.fill();

                if (star.radius > 1.8) {
                    ctx.globalAlpha = clamp(alpha * 0.55 * starsFade, 0, 1);
                    ctx.fillStyle = '#ffffff';
                    ctx.beginPath();
                    ctx.arc(star.x, star.y, star.radius * (1 + hl * 0.28) * 0.34, 0, TAU);
                    ctx.fill();
                }
            }

            // 默认隐藏名称，只在悬停、触摸或自动切换高亮时淡入显示
            const labelVis = hl * itemAlpha * starsFade;
            if (labelVis > 0.015) {
                const fontSize = labelSize * (0.96 + hl * 0.12);
                const labelText = c.group ? c.name + ' · ' + c.group : c.name;
                ctx.globalAlpha = 1;
                ctx.font = '400 ' + fontSize.toFixed(1) + 'px "NewYearKai", "KaiTi", "STKaiti", serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                // 手机 / 微信端不加文字阴影：部分 X5 / iOS WebView 的 shadowBlur 极慢且不稳定
                if (!IS_LITE_DEVICE) {
                    ctx.shadowColor = 'rgba(126, 166, 255, ' + (0.55 * labelVis).toFixed(3) + ')';
                    ctx.shadowBlur = 8 * labelVis;
                }
                ctx.fillStyle = 'rgba(226, 238, 255, ' + clamp(labelVis * (0.82 + flow * 0.1), 0, 1).toFixed(3) + ')';
                ctx.fillText(labelText, c.x + c.width * 0.5, c.y + c.height + clamp(c.size * 0.075, 14, 20) + hl * 2);
                if (!IS_LITE_DEVICE) {
                    ctx.shadowBlur = 0;
                    ctx.shadowColor = 'transparent';
                }
            }
        }

        ctx.restore();
    }

    /* --------------------------------------------------------
       星座命中检测：鼠标悬停 / 手指触摸时突出显示并显示名称
       -------------------------------------------------------- */
    function pointSegmentDistanceSquared(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const lengthSq = dx * dx + dy * dy;
        let t = lengthSq > 0 ? ((px - x1) * dx + (py - y1) * dy) / lengthSq : 0;
        t = clamp(t, 0, 1);
        const qx = x1 + dx * t;
        const qy = y1 + dy * t;
        return (px - qx) * (px - qx) + (py - qy) * (py - qy);
    }

    function findSkyFeatureAt(clientX, clientY, pointerType) {
        if (!constellations.length) { return null; }
        // 星星层被隐藏或正在淡出时不做命中检测，避免摸到看不见的图案
        if (starsHidden || starsFade < 0.2) { return null; }
        // 批次正在淡出/淡入到几乎不可见时，不响应命中，避免碰到看不见的旧图案
        if (batchAlpha < 0.35) { return null; }
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) { return null; }
        const x = (clientX - rect.left) * width / rect.width;
        const y = (clientY - rect.top) * height / rect.height;
        if (x < -60 || x > width + 60 || y < -60 || y > height + 60) { return null; }

        const isTouch = pointerType === 'touch' || pointerType === 'pen';
        const starPadding = isTouch ? 34 : 23;
        const linePadding = isTouch ? 24 : 15;
        let bestId = null;
        let bestScore = Infinity;
        const items = allSkyPatterns();

        for (let i = 0; i < items.length; i++) {
            const c = items[i];
            let score = Infinity;
            for (let j = 0; j < c.stars.length; j++) {
                const star = c.stars[j];
                const distance = Math.sqrt((x - star.x) * (x - star.x) + (y - star.y) * (y - star.y)) - starPadding;
                if (distance < score) { score = distance; }
            }
            for (let j = 0; j < c.lines.length; j++) {
                const from = c.stars[c.lines[j][0]];
                const to = c.stars[c.lines[j][1]];
                const distance = Math.sqrt(pointSegmentDistanceSquared(x, y, from.x, from.y, to.x, to.y)) - linePadding;
                if (distance < score) { score = distance; }
            }
            if (score < bestScore) {
                bestScore = score;
                bestId = c.id;
            }
        }
        return bestScore <= 0 ? bestId : null;
    }

    function releaseTouchHover(event) {
        if (event.pointerType !== 'touch' && event.pointerType !== 'pen') { return; }
        if (activeTouchId !== null && event.pointerId !== activeTouchId) { return; }
        activeTouchId = null;
        touchHoverUntil = performance.now() + TOUCH_LINGER;
    }

    window.addEventListener('pointermove', function (event) {
        if (starsHidden || starsFade < 0.2) { return; }
        // 手指拖动 / 鼠标快速划过时限制命中检测频率，避免每次移动都遍历全部星图
        const now = performance.now();
        if (now - lastHoverTest < 60) { return; }
        lastHoverTest = now;
        if (event.pointerType === 'touch' || event.pointerType === 'pen') {
            if (activeTouchId !== null && event.pointerId !== activeTouchId) { return; }
            touchHoverId = findSkyFeatureAt(event.clientX, event.clientY, 'touch');
        } else if (!event.pointerType || event.pointerType === 'mouse') {
            mouseHoverId = findSkyFeatureAt(event.clientX, event.clientY, 'mouse');
        }
    }, { passive: true });

    window.addEventListener('pointerdown', function (event) {
        if (starsHidden) { return; }
        if (event.pointerType === 'touch' || event.pointerType === 'pen') {
            activeTouchId = event.pointerId;
            touchHoverUntil = Infinity;
            touchHoverId = findSkyFeatureAt(event.clientX, event.clientY, 'touch');
        } else if (!event.pointerType || event.pointerType === 'mouse') {
            mouseHoverId = findSkyFeatureAt(event.clientX, event.clientY, 'mouse');
        }
    }, { passive: true });

    window.addEventListener('pointerup', releaseTouchHover, { passive: true });
    window.addEventListener('pointercancel', releaseTouchHover, { passive: true });
    document.documentElement.addEventListener('mouseleave', function () { mouseHoverId = null; });
    window.addEventListener('blur', function () {
        mouseHoverId = null;
        touchHoverId = null;
        touchHoverUntil = 0;
        activeTouchId = null;
    });

    /* --------------------------------------------------------
       二、雪花
       -------------------------------------------------------- */
    function makeSoftSnowSprite() {
        const size = 96;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const g = sprite.getContext('2d');
        const half = size / 2;
        const gradient = g.createRadialGradient(half, half, 0, half, half, half);
        gradient.addColorStop(0, 'rgba(255,255,255,1)');
        gradient.addColorStop(0.2, 'rgba(255,255,255,0.98)');
        gradient.addColorStop(0.38, 'rgba(238,246,255,0.62)');
        gradient.addColorStop(0.64, 'rgba(222,236,255,0.14)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gradient;
        g.fillRect(0, 0, size, size);
        return sprite;
    }

    // 六角雪花贴图：只给较大的近景雪花使用，小雪花保持柔和圆点
    function makeCrystalSnowSprite() {
        const size = 128;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const g = sprite.getContext('2d');
        const c = size / 2;

        g.translate(c, c);
        g.strokeStyle = 'rgba(255,255,255,0.95)';
        g.fillStyle = 'rgba(255,255,255,0.95)';
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.shadowColor = 'rgba(223,238,255,0.9)';
        g.shadowBlur = 5;

        // 中心柔光
        const glow = g.createRadialGradient(0, 0, 0, 0, 0, 50);
        glow.addColorStop(0, 'rgba(255,255,255,0.42)');
        glow.addColorStop(0.5, 'rgba(230,242,255,0.13)');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = glow;
        g.beginPath();
        g.arc(0, 0, 50, 0, TAU);
        g.fill();

        g.strokeStyle = 'rgba(255,255,255,0.95)';
        for (let i = 0; i < 6; i++) {
            g.save();
            g.rotate(i * Math.PI / 3);

            // 主枝
            g.lineWidth = 4.4;
            g.beginPath();
            g.moveTo(0, 0);
            g.lineTo(0, -46);
            g.stroke();

            // 两侧小枝
            for (let k = 0; k < 2; k++) {
                const distance = k === 0 ? 22 : 34;
                const length = k === 0 ? 13 : 9;
                g.lineWidth = k === 0 ? 3.2 : 2.6;
                for (let side = -1; side <= 1; side += 2) {
                    g.save();
                    g.translate(0, -distance);
                    g.rotate(side * Math.PI / 3);
                    g.beginPath();
                    g.moveTo(0, 0);
                    g.lineTo(0, -length);
                    g.stroke();
                    g.restore();
                }
            }
            g.restore();
        }

        g.fillStyle = 'rgba(255,255,255,0.98)';
        g.beginPath();
        g.arc(0, 0, 4.5, 0, TAU);
        g.fill();

        return sprite;
    }

    const softSnowSprite = makeSoftSnowSprite();
    const crystalSnowSprite = makeCrystalSnowSprite();

    function resetSnowflake(flake, initial) {
        flake.depth = typeof flake.depth === 'number' ? flake.depth : Math.pow(Math.random(), 0.85);
        // 越近（depth 越大）的雪花越大、越快；越远越小、越慢
        flake.maxSize = 3.5 + Math.pow(flake.depth, 1.45) * 13.5;
        flake.fallSpeed = 26 + Math.pow(flake.depth, 1.15) * 112;
        flake.swaySpeed = 6 + flake.depth * 17;
        flake.swayFreq = rand(0.0005, 0.0016);
        flake.phase = rand(0, TAU);
        flake.spin = rand(-0.65, 0.65);
        flake.rotation = rand(0, TAU);
        flake.twinkleSpeed = rand(0.0007, 0.0018);
        flake.twinklePhase = rand(0, TAU);
        flake.crystal = flake.depth > 0.42 && Math.random() < 0.2;
        flake.alpha = clamp(0.44 + flake.depth * 0.43 + rand(-0.04, 0.08), 0.38, 0.95);
        flake.x = rand(-20, width + 20);
        // 首次进入或重新开始下雪时，让雪花均匀铺满屏幕；之后都从顶部重新飘落
        flake.p = initial ? Math.random() : -Math.random() * 0.05;
    }

    function buildSnow() {
        const area = width * height;
        const count = Math.round(clamp(area / 6500, 80, 420));
        snowflakes = [];
        for (let i = 0; i < count; i++) {
            const flake = { depth: Math.pow(i / Math.max(1, count - 1), 0.9) * 0.98 + 0.02 };
            resetSnowflake(flake, true);
            snowflakes.push(flake);
        }
        // 按远近排序，让近景大雪花绘制在远景小雪花上面
        snowflakes.sort((a, b) => a.depth - b.depth);
    }

    function refillSnow() {
        for (let i = 0; i < snowflakes.length; i++) { resetSnowflake(snowflakes[i], true); }
    }

    function updateSnowCycle(now, dt) {
        if (snowCycleStart === null) {
            snowCycleStart = now;
            wasSnowing = true;
            snowVisibility = 1;
        }

        const elapsed = now - snowCycleStart;
        const phase = ((elapsed % SNOW_CYCLE_DURATION) + SNOW_CYCLE_DURATION) % SNOW_CYCLE_DURATION;
        const snowing = phase < SNOW_FALL_DURATION;

        if (snowing !== wasSnowing) {
            if (snowing) {
                // 停雪结束：重新铺满天空，再柔和淡入
                snowVisibility = 0;
                refillSnow();
            }
            wasSnowing = snowing;
        }

        if (snowing) {
            snowVisibility = Math.min(1, snowVisibility + dt / SNOW_FADE_IN);
        } else {
            snowVisibility = Math.max(0, snowVisibility - dt / SNOW_FADE_OUT);
        }
        return snowing;
    }

    function updateAndDrawSnow(time, dt, snowing) {
        // 停雪阶段完全淡出后不再执行雪花绘制，节省性能
        if (!snowing && snowVisibility <= 0.002) { return; }

        const margin = 28;
        const travel = height + margin * 2;

        // 缓慢变化的自然风，所有雪花都会被轻轻带向同一侧
        const wind = 5 + Math.sin(time * 0.00018) * 4.5 + Math.sin(time * 0.00043 + 1.3) * 2.4;

        for (let i = 0; i < snowflakes.length; i++) {
            const flake = snowflakes[i];

            // 越接近镜头（p 越大）下落越快，与逐渐变大的体积相呼应
            const growForSpeed = 0.52 + 0.72 * Math.min(flake.p, 1.04);
            flake.p += dt / 1000 * flake.fallSpeed * growForSpeed / travel;

            // 水平方向：风向 + 左右自然摆动
            flake.x += (wind * (0.35 + flake.depth * 0.92)
                + Math.cos(time * flake.swayFreq + flake.phase) * flake.swaySpeed) * dt / 1000;

            // 横向循环，避免雪花飘出屏幕后消失
            const wrapWidth = width + margin * 2;
            if (flake.x < -margin) { flake.x += wrapWidth; }
            else if (flake.x > width + margin) { flake.x -= wrapWidth; }

            flake.rotation += flake.spin * dt / 1000;

            if (flake.p > 1.06) {
                if (snowing) { resetSnowflake(flake, false); }
                else { flake.p = 1.06; }
                continue;
            }
            if (flake.p <= 0) { continue; }

            const p = flake.p;
            // “由小变大”：顶部是远处的小雪点，越落越接近镜头越大
            const size = flake.maxSize * (0.3 + 0.95 * Math.min(p, 1));
            const y = -margin + p * travel;

            const fadeIn = clamp(p / 0.055, 0, 1);
            const fadeOut = clamp((1.045 - p) / 0.09, 0, 1);
            const twinkle = 0.91 + 0.09 * Math.sin(time * flake.twinkleSpeed + flake.twinklePhase);
            const alpha = clamp(flake.alpha * fadeIn * fadeOut * twinkle * snowVisibility * starsFade, 0, 1);
            if (alpha < 0.012) { continue; }

            if (flake.crystal) {
                const drawSize = size * 1.34;
                ctx.save();
                ctx.translate(flake.x, y);
                ctx.rotate(flake.rotation);
                ctx.globalAlpha = alpha;
                ctx.drawImage(crystalSnowSprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
                ctx.restore();
            } else {
                ctx.globalAlpha = alpha;
                ctx.drawImage(softSnowSprite, flake.x - size / 2, y - size / 2, size, size);
            }
        }
    }

    /* --------------------------------------------------------
       三、流星
       -------------------------------------------------------- */
    const METEOR_COLORS = [
        { r: 255, g: 255, b: 255 },  // 银白
        { r: 168, g: 215, b: 255 },  // 冰蓝
        { r: 255, g: 226, b: 164 },  // 香槟金
        { r: 255, g: 168, b: 208 },  // 玫瑰粉
        { r: 196, g: 166, b: 255 },  // 紫罗兰
        { r: 142, g: 236, b: 255 },  // 青蓝
        { r: 166, g: 255, b: 218 }   // 薄荷
    ];
    METEOR_COLORS.forEach(color => {
        color.rgb = color.r + ',' + color.g + ',' + color.b;
        color.hex = 'rgb(' + color.rgb + ')';
        color.glow = makeGlowSprite(color);
    });

    function pickMeteorColor() {
        return METEOR_COLORS[Math.floor(Math.random() * METEOR_COLORS.length)];
    }

    function spawnMeteor() {
        if (meteors.length >= 3) { return; }
        const span = Math.max(width, height);
        const landscape = width / height > 1.25;
        const fromLeft = Math.random() < 0.18;
        // 快、中、慢三档速度随机；无论哪一档，都会从屏幕外完整划到另一侧
        const speedRoll = Math.random();
        let speedTier;
        let duration;
        if (speedRoll < 0.34) {
            speedTier = 'fast';
            duration = rand(1200, 1750);
        } else if (speedRoll < 0.67) {
            speedTier = 'medium';
            duration = rand(2300, 3200);
        } else {
            speedTier = 'slow';
            duration = rand(4200, 5600);
        }
        // 慢流星更常带明亮的大星头和更长的尾迹，快流星更纤细轻快
        const heroChance = speedTier === 'slow' ? 0.4 : speedTier === 'medium' ? 0.22 : 0.14;
        const hero = Math.random() < heroChance;
        // 横屏角度平缓、竖屏角度稍陡：两种屏幕都尽量从一侧完整划到另一侧
        const theta = landscape ? rand(0.34, 0.56) : rand(0.38, 0.82);
        const dirX = (fromLeft ? 1 : -1) * Math.cos(theta);
        const dirY = Math.sin(theta);
        // 尾迹比旧版明显加长：1440 宽屏幕上约 260～560 像素
        const tailLength = clamp(span * rand(0.18, 0.34), 140, 560) * (hero ? 1.14 : 1);

        // 起点放在屏幕外：从右侧（或左侧）外飞入，斜着划过整片天空
        const entryMargin = rand(18, 48);
        const exitMargin = 64;
        const startX = fromLeft ? -entryMargin : width + entryMargin;
        const startY = height * (landscape ? rand(-0.08, 0.14) : rand(-0.04, 0.22));

        // 沿飞行方向到“离开屏幕”边界所需距离：左/右边缘 或 下边缘
        const distToSide = fromLeft
            ? (width + exitMargin - startX) / dirX
            : (startX + exitMargin) / (-dirX);
        const distToBottom = (height + exitMargin - startY) / dirY;
        const headExit = Math.min(distToSide, distToBottom);
        // 再前进一整条尾迹的长度，保证星头飞出画面时，整条尾迹也已完全离场
        const travel = headExit + tailLength * 1.06 + 10;
        const speed = travel / duration * 1000;      // 像素/秒（仅用于调试记录）

        meteors.push({
            startX: startX,
            startY: startY,
            dirX: dirX,
            dirY: dirY,
            tailLength: tailLength,
            travel: travel,
            duration: duration,
            speedTier: speedTier,
            speed: speed,
            elapsed: 0,
            width: hero ? rand(2, 2.8) : rand(1.15, 1.95),
            alpha: hero ? 1 : rand(0.82, 0.98),
            glowSize: hero ? rand(62, 86) : rand(40, 58),
            color: pickMeteorColor(),
            particles: [],
            particleAcc: 0
        });
    }

    function emitMeteorParticles(meteor, p, dt) {
        if (p > 0.92 || meteor.particles.length >= 46) { meteor.particleAcc = 0; return; }

        const headDist = meteor.travel * p;
        const headX = meteor.startX + meteor.dirX * headDist;
        const headY = meteor.startY + meteor.dirY * headDist;

        meteor.particleAcc += dt;
        while (meteor.particleAcc >= 22 && meteor.particles.length < 46) {
            meteor.particleAcc -= 22;
            const along = rand(0, meteor.tailLength * 0.2);
            const speed = rand(2, 30);
            const maxLife = rand(300, 760);
            meteor.particles.push({
                x: headX - meteor.dirX * along + rand(-3, 3),
                y: headY - meteor.dirY * along + rand(-3, 3),
                vx: meteor.dirX * speed + rand(-8, 8),
                vy: meteor.dirY * speed * 0.4 + rand(-7, 9),
                life: maxLife,
                maxLife: maxLife,
                size: rand(0.55, 1.75),
                alpha: rand(0.35, 0.9)
            });
        }
    }

    function updateAndDrawMeteorParticles(meteor, dt) {
        const particles = meteor.particles;
        for (let i = particles.length - 1; i >= 0; i--) {
            const particle = particles[i];
            particle.life -= dt;
            if (particle.life <= 0) {
                particles.splice(i, 1);
                continue;
            }
            particle.x += particle.vx * dt / 1000;
            particle.y += particle.vy * dt / 1000;
            particle.vy += 6 * dt / 1000;

            const lifeRatio = particle.life / particle.maxLife;
            const alpha = particle.alpha * Math.pow(lifeRatio, 1.6);
            if (alpha < 0.012) { continue; }

            // 大一点的星屑带一圈柔光
            if (particle.size > 1.2 && !lowFxMode) {
                const glowSize = particle.size * 5.5;
                ctx.globalAlpha = alpha * 0.3 * starsFade;
                ctx.drawImage(meteor.color.glow, particle.x - glowSize / 2, particle.y - glowSize / 2, glowSize, glowSize);
            }
            ctx.globalAlpha = alpha * starsFade;
            ctx.fillStyle = meteor.color.hex;
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.size, 0, TAU);
            ctx.fill();
        }
    }

    function drawMeteorStreak(meteor, p) {
        // 流星从屏幕外飞入、到整条尾迹飞出屏幕外才结束，所以只需在入场时淡入；
        // 不再使用“飞到一半就淡出”的结尾曲线
        const fade = clamp(p / 0.055, 0, 1);
        if (fade <= 0) { return; }

        const headDist = meteor.travel * p;
        const headX = meteor.startX + meteor.dirX * headDist;
        const headY = meteor.startY + meteor.dirY * headDist;
        const tailGrow = clamp(p / 0.14, 0.36, 1);
        const tailLen = meteor.tailLength * tailGrow;
        const tailX = headX - meteor.dirX * tailLen;
        const tailY = headY - meteor.dirY * tailLen;
        const displayAlpha = fade * meteor.alpha * starsFade;
        if (displayAlpha <= 0.001) { return; }
        const rgb = meteor.color.rgb;

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // 外层宽而淡的彩色光晕：同样由尾端透明渐变到星头，避免出现生硬的圆头光条
        const haloGradient = ctx.createLinearGradient(tailX, tailY, headX, headY);
        haloGradient.addColorStop(0, 'rgba(' + rgb + ',0)');
        haloGradient.addColorStop(0.35, 'rgba(' + rgb + ',0.015)');
        haloGradient.addColorStop(0.7, 'rgba(' + rgb + ',0.07)');
        haloGradient.addColorStop(0.92, 'rgba(' + rgb + ',0.17)');
        haloGradient.addColorStop(1, 'rgba(' + rgb + ',0.25)');
        ctx.globalAlpha = displayAlpha;
        ctx.strokeStyle = haloGradient;
        ctx.lineWidth = meteor.width * 4.6;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(headX, headY);
        ctx.stroke();

        // 由透明尾端渐变到亮白发烫的星头
        const gradient = ctx.createLinearGradient(tailX, tailY, headX, headY);
        gradient.addColorStop(0, 'rgba(' + rgb + ',0)');
        gradient.addColorStop(0.25, 'rgba(' + rgb + ',0.05)');
        gradient.addColorStop(0.56, 'rgba(' + rgb + ',0.3)');
        gradient.addColorStop(0.84, 'rgba(' + rgb + ',0.84)');
        gradient.addColorStop(0.96, 'rgba(' + rgb + ',0.98)');
        gradient.addColorStop(1, 'rgba(255,255,255,1)');

        ctx.globalAlpha = displayAlpha;
        ctx.strokeStyle = gradient;
        ctx.lineWidth = meteor.width;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(headX, headY);
        ctx.stroke();

        // 尾迹后段叠一条渐隐的白热亮线，让长尾更有层次
        const coreStartX = headX - meteor.dirX * tailLen * 0.62;
        const coreStartY = headY - meteor.dirY * tailLen * 0.62;
        const coreGradient = ctx.createLinearGradient(coreStartX, coreStartY, headX, headY);
        coreGradient.addColorStop(0, 'rgba(255,255,255,0)');
        coreGradient.addColorStop(0.55, 'rgba(255,255,255,0.32)');
        coreGradient.addColorStop(1, 'rgba(255,255,255,0.95)');
        ctx.globalAlpha = displayAlpha;
        ctx.strokeStyle = coreGradient;
        ctx.lineWidth = Math.max(0.55, meteor.width * 0.34);
        ctx.beginPath();
        ctx.moveTo(coreStartX, coreStartY);
        ctx.lineTo(headX, headY);
        ctx.stroke();

        // 星头柔光与白热核心
        const glowSize = meteor.glowSize * (0.82 + 0.25 * fade);
        ctx.globalAlpha = displayAlpha * 0.86;
        ctx.drawImage(meteor.color.glow, headX - glowSize / 2, headY - glowSize / 2, glowSize, glowSize);

        ctx.globalAlpha = displayAlpha;
        ctx.fillStyle = 'rgba(255,255,255,0.97)';
        ctx.beginPath();
        ctx.arc(headX, headY, Math.max(0.95, meteor.width * 0.95), 0, TAU);
        ctx.fill();
    }

    function updateAndDrawMeteors(now, dt) {
        if (nextMeteorAt === null) { nextMeteorAt = now + rand(1800, 3600); }

        if (now >= nextMeteorAt) {
            if (meteors.length < 3) { spawnMeteor(); }
            // 偶尔来一颗结伴同行的流星，其余时间保持安静，避免喧宾夺主
            nextMeteorAt = now + (Math.random() < 0.32 ? rand(300, 800) : rand(4800, 9200));
        }

        for (let i = meteors.length - 1; i >= 0; i--) {
            const meteor = meteors[i];
            meteor.elapsed += dt;
            const p = meteor.elapsed / meteor.duration;

            emitMeteorParticles(meteor, p, dt);
            updateAndDrawMeteorParticles(meteor, dt);
            if (p < 1) { drawMeteorStreak(meteor, p); }

            if (p >= 1 && meteor.particles.length === 0) { meteors.splice(i, 1); }
        }
    }

    /* --------------------------------------------------------
       四、画布尺寸同步与动画循环
       -------------------------------------------------------- */
    // 档位切换（60↔30）时同步刷新本层节流间隔，并重置慢帧计数，避免切换瞬间误判成“卡顿”
    function syncFrameInterval() {
        const next = getTargetFrameInterval();
        if (next !== activeFrameInterval) {
            activeFrameInterval = next;
            averageFrameMs = next;
            slowFrameCount = 0;
        }
        return activeFrameInterval;
    }

    function updatePerformanceMode(dt) {
        averageFrameMs += (dt - averageFrameMs) * 0.05;
        // 阈值跟随当前目标帧间隔：60fps 档约 22ms，30fps 档约 45ms
        const slowThreshold = activeFrameInterval * 1.35;
        const goodThreshold = activeFrameInterval * 1.12;
        if (averageFrameMs > slowThreshold) { slowFrameCount++; }
        else { slowFrameCount = Math.max(0, slowFrameCount - 2); }

        if (!lowFxMode && slowFrameCount > 65) {
            lowFxMode = true;
        } else if (lowFxMode && averageFrameMs < goodThreshold) {
            lowFxMode = false;
            slowFrameCount = 0;
        }
    }

    function syncCanvasSize() {
        if (!host) { return false; }
        const nextWidth = host.clientWidth;
        const nextHeight = host.clientHeight;
        if (!nextWidth || !nextHeight) { return false; }

        // 高分屏限制分辨率：桌面最高 2 倍，手机 / 微信最高 1.5 倍，兼顾清晰度与性能
        const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
        if (nextWidth === width && nextHeight === height && nextDpr === dpr) { return true; }

        width = nextWidth;
        height = nextHeight;
        dpr = nextDpr;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        buildStars();
        buildWanderers();
        buildConstellations();
        resetBatchTransition();   // 尺寸变化重建星座后，丢弃旧批次与过渡状态，避免残留旧坐标的星图
        buildSnow();
        meteors = [];
        nextMeteorAt = null;
        return true;
    }

    /* --------------------------------------------------------
       五、对外控制接口：星星层整体显隐（长按月亮 3 秒触发）
       -------------------------------------------------------- */
    function emitStarsChange() {
        try {
            window.dispatchEvent(new CustomEvent('newyear:starschange', { detail: { hidden: starsHidden } }));
        } catch (e) { /* 旧内核不支持 CustomEvent 构造器时忽略 */ }
    }

    function setStarsHidden(hidden) {
        hidden = !!hidden;
        if (hidden === starsHidden) { return starsHidden; }
        starsHidden = hidden;
        if (hidden) {
            // 隐藏时清掉悬停状态，避免重新显现后残留高亮
            mouseHoverId = null;
            touchHoverId = null;
            touchHoverUntil = 0;
        } else {
            // 重新显现后稍等片刻再安排下一颗流星
            nextMeteorAt = null;
        }
        emitStarsChange();
        return starsHidden;
    }

    window.NewYearSky = {
        setStarsHidden: setStarsHidden,
        toggleStars: function () { return setStarsHidden(!starsHidden); },
        isStarsHidden: function () { return starsHidden; },
        // 调试 / 自测用：只读查看当前星座批次与换批过渡进度（不参与页面逻辑）
        getBatchState: function (now) {
            const t = typeof now === 'number' ? now : performance.now();
            const current = allSkyPatterns();
            return {
                ids: current.map(c => c.id),
                outgoingIds: outgoing.map(c => c.id),
                incomingAlphas: current.map((c, i) => batchItemAlpha(t, i, false)),
                outgoingAlphas: outgoing.map((c, i) => batchItemAlpha(t, i, true)),
                batchAlpha: batchAlpha,
                nextShowcaseAt: nextShowcaseAt,
                nextSwitchAt: nextShowcaseAt + (showcaseEvents === 0 ? SHOWCASE_INTERVAL : 0),
                showcaseInterval: SHOWCASE_INTERVAL,
                fadeIn: BATCH_FADE_IN,
                fadeOut: BATCH_FADE_OUT,
                stagger: BATCH_STAGGER
            };
        }
    };

    function frame(now) {
        requestAnimationFrame(frame);

        if (document.hidden) { lastTime = now; lastRenderAt = now; return; }
        // 每 250ms 才读取一次容器尺寸，避免每帧强制同步布局（打字机更新文字时尤其明显）
        if (!width || !height || now - lastSizeCheck > 250) {
            lastSizeCheck = now;
            if (!syncCanvasSize()) { lastTime = now; return; }
        }
        // 跟随自适应帧率档位：好设备 60fps，弱设备 30fps（与烟花主循环同一档位）
        const frameInterval = syncFrameInterval();
        if (lastRenderAt && now - lastRenderAt < frameInterval - 2) { return; }

        let dt = now - lastTime;
        if (!lastTime || dt <= 0) { dt = frameInterval; }
        // 低帧率设备上也尽量保持真实移动速度；同时避免切回页面时产生巨大跳变
        dt = Math.min(dt, 96);
        lastTime = now;
        lastRenderAt = now;
        updatePerformanceMode(dt);

        // 星星层淡入 / 淡出过渡
        const fadeTarget = starsHidden ? 0 : 1;
        if (starsFade !== fadeTarget) {
            const step = dt / STARS_FADE_MS;
            starsFade = fadeTarget > starsFade
                ? Math.min(fadeTarget, starsFade + step)
                : Math.max(fadeTarget, starsFade - step);
        }
        const starsActive = starsFade > 0.004;

        const snowing = updateSnowCycle(now, dt);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'lighter';
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) {
            ctx.imageSmoothingQuality = (lowFxMode || IS_LITE_DEVICE) ? 'low' : 'high';
        }

        // 星星层隐藏期间（starsFade → 0）连飘雪一起淡出，只留纯净夜空；全部隐藏后跳过绘制
        if (starsActive) {
            drawStars(now);
            drawConstellations(now, dt);
            drawWanderers(now);
            updateAndDrawMeteors(now, dt);
            updateAndDrawSnow(now, dt, snowing);
        }
        ctx.globalAlpha = 1;
    }

    // 点击“开启”时重新从“开始下雪”计时，保证进入后先完整飘雪 1 分钟
    const startButton = document.getElementById('yhBtn');
    if (startButton) {
        startButton.addEventListener('click', function () {
            snowCycleStart = null;
            wasSnowing = true;
            snowVisibility = 1;
            refillSnow();
        });
    }

    requestAnimationFrame(frame);
})();

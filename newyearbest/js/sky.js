/* ============================================================
   星空 + 游走小星星 + 真实星座 + 飘雪 + 流星背景
   - 使用独立透明画布，叠在烟花拖尾之上、主火花之下
   - 星星：上半天空更密、大小错落、柔和多色、呼吸闪烁、明暗流动；
          一部分星星会在各自附近小范围游走并忽明忽暗，一部分星星会周期性地淡出消失、再淡入出现
   - 星座：北斗七星、仙后座、猎户座、天鹅座、天琴座、天鹰座、御夫座、狮子座，
          使用真实星位连线；名称默认隐藏，悬停/触摸时突出并显示，每分钟自动轮播展示
   - 雪花：由小变大，远慢近快，带自然风摆与景深；每飘雪 1 分钟、停 2 分钟
   - 流星：从屏幕一侧飞入、横贯整屏并从另一侧完整离开，带更长的渐隐彩色尾迹
          和星屑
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

    /* 星座交互：默认不显示名称；悬停/触摸时高亮，且每分钟自动轮播展示下一个星座 */
    const SHOWCASE_INTERVAL = 60 * 1000;
    const SHOWCASE_DURATION = 8 * 1000;
    const SHOWCASE_FIRST_DELAY = 4 * 1000;
    const TOUCH_LINGER = 1600;
    let showcaseClockStart = null;
    let nextShowcaseAt = 0;
    let showcaseIndex = -1;
    let showcaseUntil = 0;
    let mouseHoverIndex = -1;
    let touchHoverIndex = -1;
    let activeTouchId = null;
    let touchHoverUntil = 0;

    /* 轻量自适应降载：持续低帧率时自动减少细碎光效，保证游走和流星顺滑 */
    let averageFrameMs = 16.7;
    let slowFrameCount = 0;
    let lowFxMode = false;

    /* --------------------------------------------------------
       一、星星
       -------------------------------------------------------- */
    const STAR_COLORS = [
        { r: 255, g: 255, b: 255, weight: 16 },  // 银白
        { r: 218, g: 233, b: 255, weight: 11 },  // 冰蓝白
        { r: 165, g: 205, b: 255, weight: 6 },   // 天蓝
        { r: 156, g: 228, b: 248, weight: 3 },   // 淡青
        { r: 174, g: 242, b: 220, weight: 2 },   // 薄荷青
        { r: 214, g: 244, b: 194, weight: 1 },   // 浅黄绿
        { r: 255, g: 244, b: 192, weight: 4 },   // 柠檬黄
        { r: 255, g: 220, b: 148, weight: 4 },   // 暖金
        { r: 255, g: 188, b: 126, weight: 2 },   // 琥珀橙
        { r: 255, g: 168, b: 148, weight: 2 },   // 珊瑚红
        { r: 255, g: 174, b: 198, weight: 2 },   // 玫瑰粉
        { r: 255, g: 186, b: 224, weight: 1 },   // 桃粉
        { r: 220, g: 190, b: 255, weight: 3 },   // 淡紫
        { r: 176, g: 190, b: 255, weight: 2 }    // 蓝紫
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
        const count = Math.round(clamp(area / 2100, 190, 880));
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
                ctx.globalAlpha = clamp(alpha * star.haloAlpha, 0, 1);
                ctx.drawImage(star.color.glow, x - haloSize / 2, y - haloSize / 2, haloSize, haloSize);
            }

            if (star.sparkle && !lowFxMode) {
                const sparkleSize = star.sparkleSize * (0.78 + breathe * 0.42) * birthScale;
                const rotation = star.sparkleRot + Math.sin(time * star.sparkleWobbleSpeed + star.breathePhase) * star.sparkleWobble;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(rotation);
                ctx.globalAlpha = clamp(alpha * star.sparkleAlpha, 0, 1);
                ctx.drawImage(star.color.sparkle, -sparkleSize / 2, -sparkleSize / 2, sparkleSize, sparkleSize);
                ctx.restore();
            }

            ctx.globalAlpha = alpha;
            ctx.fillStyle = star.color.hex;
            ctx.beginPath();
            ctx.arc(x, y, Math.max(0.22, star.radius * birthScale), 0, TAU);
            ctx.fill();

            // 大亮星中心加一点白热高光，像真正的宝石一样通透
            if (star.radius > 1.85) {
                ctx.globalAlpha = alpha * 0.62;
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
                    ctx.globalAlpha = clamp(ghostAlpha, 0, 1);
                    ctx.drawImage(w.color.glow, gx - ghostSize / 2, gy - ghostSize / 2, ghostSize, ghostSize);
                    ctx.globalAlpha = clamp(ghostAlpha * 1.55, 0, 1);
                    ctx.fillStyle = w.color.hex;
                    ctx.beginPath();
                    ctx.arc(gx, gy, Math.max(0.26, w.radius * (0.54 - g * 0.08)), 0, TAU);
                    ctx.fill();
                }
            }

            const coreRadius = w.radius * (0.9 + 0.1 * breathe);
            const haloSize = w.haloSize * (0.82 + 0.3 * breathe);
            ctx.globalAlpha = clamp(alpha * w.haloAlpha, 0, 1);
            ctx.drawImage(w.color.glow, x - haloSize / 2, y - haloSize / 2, haloSize, haloSize);

            ctx.globalAlpha = alpha;
            ctx.fillStyle = w.color.hex;
            ctx.beginPath();
            ctx.arc(x, y, coreRadius, 0, TAU);
            ctx.fill();

            ctx.globalAlpha = alpha * 0.62;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(x, y, coreRadius * 0.36, 0, TAU);
            ctx.fill();
        }
    }

    /* --------------------------------------------------------
       一（续）、真实星座：北斗七星、仙后座、猎户座、天鹅座、天琴座、天鹰座、御夫座、狮子座
       -------------------------------------------------------- */
    const CONSTELLATION_PATTERNS = [
        {
            name: '北 斗 七 星',
            aspect: 0.82,
            stars: [
                { x: 0.02, y: 0.42, radius: 1.55, rgb: [186, 214, 255] },  // 摇光
                { x: 0.24, y: 0.52, radius: 1.75, rgb: [232, 238, 255] },  // 开阳
                { x: 0.45, y: 0.45, radius: 1.85, rgb: [214, 230, 255] },  // 玉衡
                { x: 0.64, y: 0.31, radius: 1.45, rgb: [240, 240, 255] },  // 天权
                { x: 0.67, y: 0.74, radius: 1.75, rgb: [194, 224, 255] },  // 天玑
                { x: 0.93, y: 0.80, radius: 1.85, rgb: [255, 224, 166] },  // 天璇
                { x: 0.96, y: 0.38, radius: 2.05, rgb: [255, 204, 142] }   // 天枢
            ],
            lines: [[0, 1], [1, 2], [2, 3], [3, 6], [6, 5], [5, 4], [4, 3]]
        },
        {
            name: '仙 后 座',
            aspect: 0.82,
            stars: [
                { x: 0.05, y: 0.38, radius: 1.5, rgb: [255, 226, 172] },
                { x: 0.28, y: 0.76, radius: 1.85, rgb: [255, 184, 132] },
                { x: 0.50, y: 0.24, radius: 1.8, rgb: [224, 232, 255] },
                { x: 0.72, y: 0.72, radius: 1.6, rgb: [190, 215, 255] },
                { x: 0.95, y: 0.30, radius: 1.5, rgb: [166, 202, 255] }
            ],
            lines: [[0, 1], [1, 2], [2, 3], [3, 4]]
        },
        {
            name: '猎 户 座',
            aspect: 1.06,
            stars: [
                { x: 0.50, y: 0.00, radius: 1.25, rgb: [206, 224, 255] },  // 觜宿一
                { x: 0.22, y: 0.17, radius: 2.15, rgb: [255, 172, 122] },  // 参宿四
                { x: 0.77, y: 0.23, radius: 1.85, rgb: [206, 226, 255] },  // 参宿五
                { x: 0.41, y: 0.55, radius: 1.65, rgb: [174, 220, 255] },  // 参宿一
                { x: 0.53, y: 0.53, radius: 1.78, rgb: [194, 230, 255] },  // 参宿二
                { x: 0.65, y: 0.50, radius: 1.65, rgb: [168, 210, 255] },  // 参宿三
                { x: 0.27, y: 1.02, radius: 1.85, rgb: [204, 224, 255] },  // 参宿六
                { x: 0.76, y: 1.00, radius: 2.1, rgb: [160, 205, 255] }    // 参宿七
            ],
            lines: [[0, 1], [0, 2], [1, 3], [2, 5], [3, 4], [4, 5], [3, 6], [5, 7], [6, 7]]
        },
        {
            name: '天 鹅 座',
            aspect: 0.96,
            stars: [
                { x: 0.44, y: 0.04, radius: 2.15, rgb: [188, 216, 255] },  // 天津四
                { x: 0.48, y: 0.44, radius: 1.7, rgb: [236, 234, 255] },   // 天津一
                { x: 0.52, y: 0.91, radius: 1.5, rgb: [255, 208, 142] },   // 辇道增七
                { x: 0.05, y: 0.56, radius: 1.55, rgb: [255, 196, 138] },  // 天津九
                { x: 0.94, y: 0.34, radius: 1.7, rgb: [186, 214, 255] }    // 天津二
            ],
            lines: [[0, 1], [1, 2], [3, 1], [1, 4]]
        },
        {
            name: '天 琴 座',
            aspect: 0.96,
            stars: [
                { x: 0.46, y: 0.06, radius: 2.2, rgb: [194, 220, 255] },   // 织女一
                { x: 0.29, y: 0.43, radius: 1.4, rgb: [222, 230, 255] },   // 渐台二
                { x: 0.40, y: 0.78, radius: 1.5, rgb: [204, 222, 255] },   // 渐台三
                { x: 0.66, y: 0.74, radius: 1.45, rgb: [255, 198, 150] },
                { x: 0.72, y: 0.37, radius: 1.35, rgb: [220, 230, 255] }
            ],
            lines: [[0, 1], [0, 4], [1, 2], [2, 3], [3, 4]]
        },
        {
            name: '天 鹰 座',
            aspect: 0.8,
            stars: [
                { x: 0.48, y: 0.35, radius: 2.2, rgb: [224, 234, 255] },   // 河鼓二（牛郎星）
                { x: 0.35, y: 0.24, radius: 1.5, rgb: [255, 206, 150] },   // 河鼓三
                { x: 0.61, y: 0.45, radius: 1.45, rgb: [206, 222, 255] },  // 河鼓一
                { x: 0.16, y: 0.68, radius: 1.4, rgb: [198, 218, 255] },
                { x: 0.78, y: 0.72, radius: 1.45, rgb: [230, 232, 255] },
                { x: 0.92, y: 0.44, radius: 1.4, rgb: [196, 216, 255] }
            ],
            lines: [[1, 0], [0, 2], [0, 3], [2, 4], [0, 5]]
        },
        {
            name: '御 夫 座',
            aspect: 0.9,
            stars: [
                { x: 0.27, y: 0.14, radius: 2.2, rgb: [255, 226, 160] },   // 五车二
                { x: 0.57, y: 0.07, radius: 1.7, rgb: [214, 228, 255] },   // 五车三
                { x: 0.82, y: 0.34, radius: 1.5, rgb: [224, 232, 255] },   // 五车四
                { x: 0.67, y: 0.80, radius: 1.55, rgb: [255, 214, 154] },  // 五车一
                { x: 0.21, y: 0.74, radius: 1.65, rgb: [206, 224, 255] }   // 五车五
            ],
            lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]
        },
        {
            name: '狮 子 座',
            aspect: 1.0,
            stars: [
                { x: 0.82, y: 0.62, radius: 2.1, rgb: [188, 216, 255] },   // 轩辕十四
                { x: 0.64, y: 0.54, radius: 1.45, rgb: [230, 232, 255] },  // 轩辕十三
                { x: 0.48, y: 0.43, radius: 1.85, rgb: [255, 218, 150] },  // 轩辕十二
                { x: 0.36, y: 0.31, radius: 1.5, rgb: [214, 226, 255] },   // 轩辕十一
                { x: 0.25, y: 0.22, radius: 1.4, rgb: [230, 230, 255] },   // 轩辕十
                { x: 0.18, y: 0.37, radius: 1.5, rgb: [255, 214, 156] },   // 轩辕九
                { x: 0.92, y: 0.73, radius: 1.95, rgb: [194, 216, 255] },  // 五帝座一
                { x: 0.64, y: 0.80, radius: 1.6, rgb: [224, 232, 255] },   // 西上相
                { x: 0.79, y: 0.90, radius: 1.45, rgb: [218, 226, 255] }   // 西次相
            ],
            lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 7], [7, 8], [8, 6], [0, 6]]
        }
    ];

    CONSTELLATION_PATTERNS.forEach(pattern => {
        pattern.stars.forEach(star => {
            const color = { r: star.rgb[0], g: star.rgb[1], b: star.rgb[2] };
            color.rgb = star.rgb.join(',');
            color.hex = 'rgb(' + color.rgb + ')';
            color.glow = makeGlowSprite(color);
            star.color = color;
        });
    });

    function addConstellation(pattern, x, y, size) {
        const scale = clamp(size / 185, 0.86, 1.35);
        return {
            name: pattern.name,
            x: x,
            y: y,
            size: size,
            aspect: pattern.aspect,
            lines: pattern.lines,
            linePhase: rand(0, TAU),
            highlight: 0,
            stars: pattern.stars.map(star => ({
                x: x + star.x * size,
                y: y + star.y * size,
                radius: star.radius * scale,
                color: star.color,
                alpha: clamp(0.74 + star.radius * 0.1, 0.82, 1),
                haloSize: star.radius * scale * rand(8.5, 12),
                haloAlpha: rand(0.24, 0.4),
                twinkleSpeed: rand(0.00045, 0.00095),
                phase: rand(0, TAU)
            }))
        };
    }

    function buildConstellations() {
        constellations = [];
        const landscape = width / height >= 1.18;
        const patterns = CONSTELLATION_PATTERNS;
        const placed = new Array(patterns.length);
        const add = (index, x, y, size) => {
            placed[index] = addConstellation(patterns[index], x, y, size);
        };

        if (landscape) {
            // 左侧：北斗七星、天琴座、天鹰座
            add(0, width * 0.06, height * 0.065, clamp(width * 0.155, 170, 275));
            add(4, width * 0.075, height * 0.34, clamp(width * 0.075, 68, 112));
            add(5, width * 0.08, height * 0.525, clamp(width * 0.082, 72, 122));
            // 上方：仙后座、天鹅座
            add(1, width * 0.39, height * 0.06, clamp(width * 0.125, 140, 215));
            add(3, width * 0.54, height * 0.06, clamp(width * 0.102, 115, 180));
            // 右侧：猎户座、御夫座、狮子座
            add(2, width * 0.70, height * 0.275, clamp(width * 0.095, 110, 170));
            add(6, width * 0.70, height * 0.515, clamp(width * 0.08, 75, 120));
            add(7, width * 0.855, height * 0.40, clamp(width * 0.075, 68, 112));
        } else {
            // 竖屏：左右两列错开，中间留给“点击开启”和烟花按钮
            add(0, width * 0.05, height * 0.065, clamp(width * 0.36, 118, 185));
            add(4, width * 0.06, height * 0.235, clamp(width * 0.20, 70, 105));
            add(5, width * 0.055, height * 0.365, clamp(width * 0.21, 72, 108));
            add(6, width * 0.055, height * 0.52, clamp(width * 0.21, 72, 108));
            add(1, width * 0.41, height * 0.045, clamp(width * 0.28, 100, 158));
            add(2, width * 0.63, height * 0.24, clamp(width * 0.25, 90, 140));
            add(3, width * 0.67, height * 0.40, clamp(width * 0.21, 72, 108));
            add(7, width * 0.65, height * 0.535, clamp(width * 0.22, 75, 112));
        }
        // 保持固定顺序：北斗七星 → 仙后座 → 猎户座 → 天鹅座 → 天琴座 → 天鹰座 → 御夫座 → 狮子座
        constellations = placed.filter(Boolean);
    }

    function drawConstellations(time, dt) {
        if (!constellations.length) { return; }

        // 手指抬起后名称短暂保留，方便看清；超时后恢复默认隐藏
        if (activeTouchId === null && touchHoverIndex >= 0 && time >= touchHoverUntil) {
            touchHoverIndex = -1;
        }
        const hoveredIndex = mouseHoverIndex >= 0 ? mouseHoverIndex : touchHoverIndex;

        // 每隔一分钟，自动轮播展示下一个星座约 8 秒
        if (showcaseClockStart === null) {
            showcaseClockStart = time;
            nextShowcaseAt = time + SHOWCASE_FIRST_DELAY;
        }
        if (time >= nextShowcaseAt) {
            showcaseIndex = (showcaseIndex + 1) % constellations.length;
            showcaseUntil = time + SHOWCASE_DURATION;
            nextShowcaseAt = time + SHOWCASE_INTERVAL;
        }
        const featuredIndex = hoveredIndex >= 0
            ? hoveredIndex
            : (time < showcaseUntil ? showcaseIndex : -1);

        const labelSize = clamp(width * 0.0095, 10.5, 14.5);
        const ease = dt > 0 ? Math.min(1, dt / 170) : 0.2;
        ctx.save();

        for (let i = 0; i < constellations.length; i++) {
            const c = constellations[i];
            const targetHighlight = i === featuredIndex ? 1 : 0;
            c.highlight += (targetHighlight - c.highlight) * ease;
            if (Math.abs(c.highlight - targetHighlight) < 0.002) { c.highlight = targetHighlight; }
            const hl = clamp(c.highlight, 0, 1);
            const flow = 0.5 + 0.5 * Math.sin(time * 0.00082 - c.x * 0.002 + c.linePhase);

            // 默认只有很淡的连线；选中时线条变亮、变粗，形成明显突出
            ctx.globalAlpha = 1;
            ctx.lineWidth = clamp(c.size * 0.0042, 0.55, 1.05) * (1 + hl * 0.75);
            ctx.lineCap = 'round';
            const lineR = Math.round(168 + hl * 48);
            const lineG = Math.round(198 + hl * 32);
            ctx.strokeStyle = 'rgba(' + lineR + ',' + lineG + ',255,' + (0.11 + flow * 0.035 + hl * 0.5).toFixed(3) + ')';
            ctx.beginPath();
            for (let j = 0; j < c.lines.length; j++) {
                const from = c.stars[c.lines[j][0]];
                const to = c.stars[c.lines[j][1]];
                ctx.moveTo(from.x, from.y);
                ctx.lineTo(to.x, to.y);
            }
            ctx.stroke();

            // 星座里的每一颗真实亮星
            for (let j = 0; j < c.stars.length; j++) {
                const star = c.stars[j];
                const breathe = 0.5 + 0.5 * Math.sin(time * star.twinkleSpeed + star.phase);
                const alpha = clamp(star.alpha * (0.55 + 0.28 * breathe + 0.1 * flow + hl * 0.15), 0, 1);
                const haloSize = star.haloSize * (0.9 + breathe * 0.2) * (1 + hl * 0.55);
                ctx.globalAlpha = clamp(alpha * star.haloAlpha * (1 + hl * 0.9), 0, 1);
                ctx.drawImage(star.color.glow, star.x - haloSize / 2, star.y - haloSize / 2, haloSize, haloSize);

                ctx.globalAlpha = alpha;
                ctx.fillStyle = star.color.hex;
                ctx.beginPath();
                ctx.arc(star.x, star.y, star.radius * (1 + hl * 0.28), 0, TAU);
                ctx.fill();

                if (star.radius > 1.8) {
                    ctx.globalAlpha = alpha * 0.55;
                    ctx.fillStyle = '#ffffff';
                    ctx.beginPath();
                    ctx.arc(star.x, star.y, star.radius * (1 + hl * 0.28) * 0.34, 0, TAU);
                    ctx.fill();
                }
            }

            // 默认隐藏名称，只在悬停、触摸或自动轮播高亮时淡入显示
            if (hl > 0.015) {
                const fontSize = labelSize * (0.96 + hl * 0.12);
                ctx.globalAlpha = 1;
                ctx.font = '400 ' + fontSize.toFixed(1) + 'px "NewYearKai", "KaiTi", "STKaiti", serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.shadowColor = 'rgba(126, 166, 255, ' + (0.55 * hl).toFixed(3) + ')';
                ctx.shadowBlur = 8 * hl;
                ctx.fillStyle = 'rgba(226, 238, 255, ' + clamp(hl * (0.82 + flow * 0.1), 0, 1).toFixed(3) + ')';
                ctx.fillText(c.name, c.x + c.size * 0.5, c.y + c.size * c.aspect + clamp(c.size * 0.075, 14, 20) + hl * 2);
                ctx.shadowBlur = 0;
                ctx.shadowColor = 'transparent';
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

    function findConstellationAt(clientX, clientY, pointerType) {
        if (!constellations.length) { return -1; }
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) { return -1; }
        const x = (clientX - rect.left) * width / rect.width;
        const y = (clientY - rect.top) * height / rect.height;
        if (x < -60 || x > width + 60 || y < -60 || y > height + 60) { return -1; }

        const isTouch = pointerType === 'touch' || pointerType === 'pen';
        const starPadding = isTouch ? 34 : 23;
        const linePadding = isTouch ? 24 : 15;
        let bestIndex = -1;
        let bestScore = Infinity;

        for (let i = 0; i < constellations.length; i++) {
            const c = constellations[i];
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
                bestIndex = i;
            }
        }
        return bestScore <= 0 ? bestIndex : -1;
    }

    function releaseTouchHover(event) {
        if (event.pointerType !== 'touch' && event.pointerType !== 'pen') { return; }
        if (activeTouchId !== null && event.pointerId !== activeTouchId) { return; }
        activeTouchId = null;
        touchHoverUntil = performance.now() + TOUCH_LINGER;
    }

    window.addEventListener('pointermove', function (event) {
        if (event.pointerType === 'touch' || event.pointerType === 'pen') {
            if (activeTouchId !== null && event.pointerId !== activeTouchId) { return; }
            touchHoverIndex = findConstellationAt(event.clientX, event.clientY, 'touch');
        } else if (!event.pointerType || event.pointerType === 'mouse') {
            mouseHoverIndex = findConstellationAt(event.clientX, event.clientY, 'mouse');
        }
    }, { passive: true });

    window.addEventListener('pointerdown', function (event) {
        if (event.pointerType === 'touch' || event.pointerType === 'pen') {
            activeTouchId = event.pointerId;
            touchHoverUntil = Infinity;
            touchHoverIndex = findConstellationAt(event.clientX, event.clientY, 'touch');
        } else if (!event.pointerType || event.pointerType === 'mouse') {
            mouseHoverIndex = findConstellationAt(event.clientX, event.clientY, 'mouse');
        }
    }, { passive: true });

    window.addEventListener('pointerup', releaseTouchHover, { passive: true });
    window.addEventListener('pointercancel', releaseTouchHover, { passive: true });
    document.documentElement.addEventListener('mouseleave', function () { mouseHoverIndex = -1; });
    window.addEventListener('blur', function () {
        mouseHoverIndex = -1;
        touchHoverIndex = -1;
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
            const alpha = clamp(flake.alpha * fadeIn * fadeOut * twinkle * snowVisibility, 0, 1);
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
                ctx.globalAlpha = alpha * 0.3;
                ctx.drawImage(meteor.color.glow, particle.x - glowSize / 2, particle.y - glowSize / 2, glowSize, glowSize);
            }
            ctx.globalAlpha = alpha;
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
        const displayAlpha = fade * meteor.alpha;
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
    function updatePerformanceMode(dt) {
        averageFrameMs += (dt - averageFrameMs) * 0.05;
        if (averageFrameMs > 30) { slowFrameCount++; }
        else { slowFrameCount = Math.max(0, slowFrameCount - 2); }

        if (!lowFxMode && slowFrameCount > 75) {
            lowFxMode = true;
        } else if (lowFxMode && averageFrameMs < 20) {
            lowFxMode = false;
            slowFrameCount = 0;
        }
    }

    function syncCanvasSize() {
        if (!host) { return false; }
        const nextWidth = host.clientWidth;
        const nextHeight = host.clientHeight;
        if (!nextWidth || !nextHeight) { return false; }

        // 高分辨率屏幕上限制到 2 倍，兼顾清晰度与性能
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (nextWidth === width && nextHeight === height && nextDpr === dpr) { return true; }

        width = nextWidth;
        height = nextHeight;
        dpr = nextDpr;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        buildStars();
        buildWanderers();
        buildConstellations();
        buildSnow();
        meteors = [];
        nextMeteorAt = null;
        return true;
    }

    function frame(now) {
        requestAnimationFrame(frame);

        if (document.hidden) { lastTime = now; return; }
        if (!syncCanvasSize()) { lastTime = now; return; }

        let dt = now - lastTime;
        if (!lastTime || dt < 0) { dt = 16.67; }
        // 低帧率设备上也尽量保持真实移动速度；同时避免切回页面时产生巨大跳变
        dt = Math.min(dt, 96);
        lastTime = now;
        updatePerformanceMode(dt);

        const snowing = updateSnowCycle(now, dt);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'lighter';
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) { ctx.imageSmoothingQuality = 'high'; }

        drawStars(now);
        drawConstellations(now, dt);
        drawWanderers(now);
        updateAndDrawMeteors(now, dt);
        updateAndDrawSnow(now, dt, snowing);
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

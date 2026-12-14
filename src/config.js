// 全局配置：所有可调参数集中在这里，方便后续调优。

export const CONFIG = {
  // ---------- 摄像头 ----------
  video: { width: 1280, height: 720, facingMode: "user" },
  mirror: true,          // 自拍镜像：视频 CSS 翻转，坐标在 JS 中做 (1-x) 镜像

  // ---------- 检测模型 ----------
  models: {
    wasmBase: "/vendor/mediapipe/wasm",
    face: "/models/face_landmarker.task",
    hand: "/models/hand_landmarker.task",
    pose: "/models/pose_landmarker_lite.task",
    selfie: "/models/selfie_segmenter.tflite", // 人物分割：问号弹幕从人的背后飘过
    // 人脸模型单独的 delegate：GPU 正常可用；若个别机器上异常可改 "CPU"
    faceDelegate: "GPU",
  },
  poseEveryNFrames: 2,   // 身体检测隔帧跑一次，省性能

  // ---------- 人物分割（仅 CONFUSED 的人后飘过需要） ----------
  segment: {
    everyNFrames: 2,     // 隔帧分割：掩码与配对帧画面复用到下一帧，省一半开销
  },

  // ---------- 手部 ----------
  hand: {
    numHands: 2,
    openFingersNeeded: 4,   // 伸直手指数 >= 4 判定张开手掌（拇指可选）
    fistMaxFingers: 1,      // 伸直手指数 <= 1 判定握拳
    debounceFrames: 3,      // 状态需连续 N 帧一致才切换（防抖）
  },

  // ---------- 眨眼 (SAD) ----------
  blink: {
    closedAt: 0.5,          // blendshape > 0.5 视为闭眼
    openAt: 0.25,           // blendshape < 0.25 视为睁眼（滞回区间防抖）
    cooldownMs: 600,        // 单眼两次触发的最小间隔
    dropsPerBlink: 1,       // 一次有效眨眼生成一滴眼泪
  },

  // ---------- SAD 水滴：重力下落 + 手掌轨迹局部拨动 ----------
  tearInteraction: {
    radiusRatio: 0.18,      // 可见画面宽度的 18%，加水滴接触半径
    smoothingMs: 80,        // 手掌坐标低通时间常数（ms）
    velocitySmoothingMs: 60,
    maxHandSpeed: 1100,     // 平滑手速上限（px/s），拒绝追踪跳点
    minHandSpeed: 25,       // 原始位移与平滑手速均需越过此值才发出扰动
    speedFade: 80,          // 从静止到有效划动的平滑过渡区间（px/s）
    impulseGain: 3.2,       // 手速 × 采样时长 → 局部速度增量（/s）
    spread: 0.32,           // 垂直于划动方向、向轨迹两侧散开的比例
    propagationMs: 110,    // 外圈最大传播延迟，中心最先响应（ms）
    pulseMs: 100,           // 单次拨动的柔和施力时长（ms）
    inertiaDamping: 2.8,   // 扰动后横向惯性耗散（/s），不抵消原有重力
    inertiaScale: 20,      // 累积扰动速度达到此值才使用完整耗散，弱拨动平滑过渡
    maxKickSpeed: 320,     // 扰动后横向速度上限（px/s）
    maxLiftSpeed: 240,     // 向上拨动速度上限（px/s），随后仍由重力带回下落
    rollingFriction: 1.1,  // 沿用底部拨动后的滚动摩擦
    releaseMs: 250,         // 丢失识别轨迹的清理时间（ms）
    idleAmplitude: 2,      // 沿用落稳后约 1–2px 微浮动
    idlePeriod: 5.5,
    responseVariation: 0.08,// 仅用于保留已有微浮动个体差异
  },

  // ---------- 握拳挥动 (ANGRY) ----------
  angry: {
    shakeSpeed: 300,        // 拳头平滑速度阈值（px/s）：明显挥动才触发，普通握拳不触发
    cooldownMs: 300,        // 每只手独立冷却，仍须低速重新准备才可再次触发
    smoothingMs: 40,
    peakRetention: 0.75,
    rearmSpeed: 140,
    rearmMs: 60,
    blastsPerBurst: [5, 7], // 每次迸发生成的爆炸纹样数量范围
  },

  // ANGRY 参考图：拳头中心留空、5–7 个原地短震图案环绕。
  angryFx: {
    maxActive: 28,           // 同点刷新不叠加；最多保留约四圈
    size: [150, 210],       // 沿用原半最长边范围
    sizeScale: 1.3,
    durationMs: 2200,       // 从触发到消失的总时长
    durationJitterMs: 120,  // 个体寿命 ±120ms，不同时消失
    burstMs: 130,           // 保持原爆发速度
    shakeMs: [320, 480],    // 恢复原版短震时长，随后原地清晰停留
    shakeAmplitude: 3.6,
    shakeFadeMs: 120,
    shakeStartRatio: 0.7,
    shakeSecondary: 0.6,
    shakeFrequencyX: [0.09, 0.037], // 原版弧度/ms，不改变震颤节奏
    shakeFrequencyY: [0.083, 0.041],
    launchSpreadMs: 0,     // 整圈立即出现
    placementAttempts: 64, // 每个新图案有限次随机尝试；放不下就少生成
    placementGap: 4,      // 不透明内容包围盒之间的额外间距（px）
    ringRadius: [185, 305], // 收紧拳头周围的环绕范围，不向全屏搜索
    ringHole: 40,          // 保留拳头中心空区，同时让图案更贴近拳头
    ringAngleJitter: 0.10, // 每个角度槽位的轻微随机变化（弧度）
    maxBoundsOverlap: 0.18,// 外接矩形允许少量空白角重叠，避免过度拒绝稀疏像素素材
    minVisibleRatio: 0.12, // 参考图边缘允许裁切，但不能完全生成在画面外
    refreshRadius: 100,    // 近处再次挥拳刷新原圈，兼容手部识别 ID 变化
    fadeInMs: 35,
    fadeStartRatio: 0.76,   // 前 76% 时间保持清晰，最后阶段才淡出
    fadeShrink: 0.08,
  },

  // ---------- 双手遮脸 (SHY) ----------
  coverFace: {
    margin: 0.45,           // 手掌落点允许超出脸部包围盒的比例（相对脸宽）
    minHoldMs: 250,         // 需持续遮挡这么久才进入状态
    ringIntervalMs: 380,    // 圆环生成间隔
  },

  // ---------- 张大嘴巴 (SURPRISED) ----------
  surprise: {
    jawOpenAt: 0.5,         // jawOpen blendshape 超过该值判定“张大嘴”（说话通常 < 0.4）
    minHoldMs: 250,         // 嘴巴需保持张开这么久才触发
    rearmJaw: 0.2,          // 嘴闭上回落到该值以下才重新武装
    cooldownMs: 2000,
  },

  // ---------- 烟花齐射 (SURPRISED 视觉) ----------
  surpriseFx: {
    volley: [18, 22],       // 每次触发的烟花数量
    maxActive: 28,          // 场上烟花同时存在上限，防止连续触发无限累积
    size: [55, 105],        // 烟花半宽（px），保持素材原始宽高比，逐枚随机形成大小变化
    sizeTiers: [
      { id: "large", weight: 0.20, scale: [1.5, 1.7], extraHoldMs: [200, 400] },
      { id: "medium", weight: 0.50, scale: [1.0, 1.2], extraHoldMs: [0, 0] },
      { id: "small", weight: 0.30, scale: [0.75, 0.9], extraHoldMs: [0, 0] },
    ],
    launchIntervalMs: [180, 280], // 错峰发射，减少同一时刻的重叠
    riseMs: [600, 800],     // 阶段一：上升时长
    revealMs: [700, 1000],  // 阶段二：由内向外像素扩散时长
    holdMs: [900, 1600],    // 阶段三：完整绽放停留时长
    fadeMs: [700, 1000],    // 停留结束后的淡出时长
  },

  // ---------- 靠近摄像头 (SURPRISED 之靠近路径) ----------
  approach: {
    baselineMs: 2500,       // 脸部尺寸基线的平滑时间
    triggerRatio: 1.28,     // 当前脸宽 / 基线 超过该值触发
    rearmRatio: 1.08,       // 回落到该值以下才重新武装
    minFaceAgeMs: 800,      // 刚出现脸的 0.8s 内不判定
    cooldownMs: 1200,       // 两次烟花之间的最小间隔
  },

  // ---------- 手指指到下巴 (CONFUSED) ----------
  chin: {
    radiusOfFaceWidth: 0.55, // 食指尖与下巴距离 < 0.55 * 脸宽 判定“指到下巴”
    cooldownMs: 2800,
  },

  // ---------- 问号群组 (CONFUSED 视觉) ----------
  confused: {
    groupsPerTrigger: [44, 56], // 每次触发的问号群组数量（错峰分批进入，持续弹幕）
    maxGroups: 120,             // 场上群组总量上限（含未出场，约两次触发的量），防止无限累积
  },

  // ---------- 通用 ----------
  fx: {
    maxElements: 240,       // 场上元素上限，超出丢弃最老的
  },

  // 各情绪的占位配色（之后替换正式素材时可继续用 tint 或完全弃用）
  colors: {
    happy:     "#ff8fc7",
    happyAlt:  "#ffd166",
    sad:       "#6fb7ff",
    angry:     "#ff5a4e",
    shy:       "#ffb3c1",
    surprised: "#ffd166",
    confused:  "#b39ddb",
  },
};

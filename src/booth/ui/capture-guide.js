// 独立原生模态覆盖层：不改动目标元素的样式、层级、事件或摄像头渲染。
export function mountCaptureGuide(root) {
  const help = document.createElement('button');
  help.type = 'button';
  help.className = 'booth-guide-help';
  help.textContent = '?';
  help.setAttribute('aria-label', '查看拍摄操作引导');
  help.setAttribute('aria-haspopup', 'dialog');
  help.setAttribute('aria-controls', 'booth-capture-guide');
  help.setAttribute('aria-expanded', 'false');
  const dialog = document.createElement('dialog');
  dialog.id = 'booth-capture-guide';
  dialog.className = 'booth-guide';
  dialog.setAttribute('aria-labelledby', 'booth-guide-title');
  dialog.setAttribute('aria-describedby', 'booth-guide-copy');
  dialog.innerHTML = '<div class="booth-guide-marks" aria-hidden="true"></div><section class="booth-guide-card"></section>';
  const marks = dialog.querySelector('.booth-guide-marks');
  const card = dialog.querySelector('.booth-guide-card');
  document.body.append(help, dialog);
  const steps = [
    {
      title: '选择情绪，开始互动',
      copy: '点击情绪按钮，选择想要表达的心情。面对镜头做出动作，与画面中的像素互动，不同的情绪会产生不同的视觉效果。',
      targets: [
        { element: root.querySelector('.mood-keys'), label: '情绪选择按键', side: 'left' },
      ],
    },
    {
      title: '调整画面与特效',
      copy: '通过现有滤镜控制调整复古黑白影像效果。需要重新尝试时，点击 RESET 清除当前实时特效，不影响已经拍摄的照片。',
      targets: [
        { element: root.querySelector('[data-action="filter"]'), label: '滤镜调整', side: 'right' },
        { element: root.querySelector('[data-action="reset"]'), label: '清除特效', side: 'left' },
      ],
    },
    {
      title: '按下快门，记录情绪',
      copy: '看到喜欢的画面，就按下快门记录这一瞬间。屏幕内 FRAME 显示拍摄进度；DELETE 删除最近一张已拍照片。拍满四张后，点击 DEVELOP PHOTO STRIP 出片。',
      targets: [
        { element: root.querySelector('.shutter-btn'), label: '快门拍摄', side: 'right' },
        { element: root.querySelector('[data-action="delete"]'), label: '删除照片', side: 'left' },
      ],
    },
  ];
  let step = 0, frame = 0, disposed = false, previousFocus = null, signature = '';
  let targets = [];
  const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), Math.max(lo, hi));
  const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const spacing = { edge: 16, camera: 32, text: 8, labels: 16 };
  const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const expand = (r, n) => box(r.left - n, r.top - n, r.right - r.left + n * 2, r.bottom - r.top + n * 2);
  // 线段与矩形的实际相交检测（也用于斜线），避免穿过预览、文案和其他控件。
  function hits(a, b, r) {
    let lo = 0, hi = 1;
    for (const [axis, min, max] of [[0,r.left,r.right],[1,r.top,r.bottom]]) {
      const d = b[axis] - a[axis];
      if (Math.abs(d) < .001) { if (a[axis] <= min || a[axis] >= max) return false; }
      else { const t1 = (min-a[axis])/d, t2 = (max-a[axis])/d;
        lo = Math.max(lo,Math.min(t1,t2));hi = Math.min(hi,Math.max(t1,t2)); }
    }
    return lo < hi;
  }
  function boundary(r, toward) {
    const x = (r.left+r.right)/2, y = (r.top+r.bottom)/2;
    const dx = toward[0]-x, dy = toward[1]-y;
    const t = Math.min(dx ? (r.right-r.left)/2/Math.abs(dx) : Infinity,
      dy ? (r.bottom-r.top)/2/Math.abs(dy) : Infinity);
    return [x+dx*t,y+dy*t];
  }
  // 将原有文字/出片入口从候选留白中扣除；只计算覆盖层，不改页面布局。
  function freeRegions(regions, obstacles) {
    return obstacles.reduce((areas, obstacle) => areas.flatMap(area => {
      if (!overlap(area, obstacle)) return [area];
      return [
        box(area.left, area.top, obstacle.left - area.left, area.height),
        box(obstacle.right, area.top, area.right - obstacle.right, area.height),
        box(area.left, area.top, area.width, obstacle.top - area.top),
        box(area.left, obstacle.bottom, area.width, area.bottom - obstacle.bottom),
      ].filter(r => r.width > 0 && r.height > 0).map(r => ({ ...r, side: area.side }));
    }), regions);
  }

  function position() {
    if (!dialog.open || disposed) return;
    const rects = targets.map(t => t.element.getBoundingClientRect());
    const camera = root.querySelector('.camera-unit').getBoundingClientRect();
    const header = root.querySelector('.topbar').getBoundingClientRect();
    const textRects = [...root.querySelectorAll('.capture-heading h1, .capture-heading p, .develop-cta:not([hidden])')]
      .flatMap(e => { if (e.matches('button')) return [e.getBoundingClientRect()];
        const range = document.createRange();range.selectNodeContents(e);return [...range.getClientRects()];
      }).filter(r => r.width && r.height);
    const obstacles = textRects.map(r => expand(r, innerWidth < 600 ? 4 : spacing.text));
    const width = innerWidth, height = innerHeight;
    const desktop = width > 880;
    const next = JSON.stringify([step, width, height, camera.x, camera.y, camera.width, camera.height,
      ...rects.map(r => [r.x, r.y, r.width, r.height]), ...textRects.map(r => [r.x, r.y, r.width, r.height]),
      ...targets.map(t => [t.labelNode.offsetWidth, t.labelNode.offsetHeight])]);
    if (signature !== next) {
      signature = next;
      // 所有可选区域都在相机主体外，不存在回退到摄像头内部的分支。
      const { edge } = spacing;
      const gap = width < 600 ? 12 : spacing.camera;
      const top = Math.max(edge, header.bottom + 24);
      const bottom = Math.max(camera.bottom + gap,
        ...textRects.filter(r => r.top >= camera.bottom).map(r => r.bottom + spacing.text));
      const baseRegions = [
        { side: 'right', ...box(camera.right + gap, top, width - camera.right - gap - edge, height - top - edge) },
        { side: 'left', ...box(edge, top, camera.left - gap - edge, height - top - edge) },
        { side: 'bottom', ...box(edge, bottom, width - edge * 2, height - bottom - edge) },
        { side: 'top', ...box(edge, top, width - edge * 2, camera.top - top - gap) },
      ].filter(r => r.width > 0 && r.height > 0);
      const regions = freeRegions(baseRegions, obstacles);
      const labelWidth = Math.max(...targets.map(t => t.labelNode.offsetWidth));
      const centralized = Math.min(camera.left - gap - edge, width - camera.right - gap - edge) < labelWidth;
      const order = targets.map((_,i) => i).sort((a,b) => (targets[a].side === 'right' ? -1 : 1)-(targets[b].side === 'right' ? -1 : 1));
      const panelHeight = Math.max(...targets.map(t => t.labelNode.offsetHeight));
      const panelRegions = baseRegions.filter(r => ['top','bottom'].includes(r.side) && r.height >= panelHeight);
      let best = null;
      const rightRegions = regions.filter(r => r.side === 'right' && r.width >= 150 && r.height >= 90);
      for (const region of desktop && rightRegions.length ? rightRegions : regions) {
        if (region.width < 150 || region.height < 90) continue;
        const reserve = centralized && ['top','bottom'].includes(region.side)
          && !panelRegions.some(r => r.side !== region.side) ? panelHeight + 24 : 0;
        if (region.height - reserve < 90) continue;
        const cw = Math.min(360, region.width);
        card.style.width = `${cw}px`;
        card.classList.toggle('booth-guide-card-narrow', cw < 240);
        card.style.maxHeight = '';
        const naturalHeight = card.offsetHeight;
        const available = region.height - reserve;
        const cost = Math.max(0, naturalHeight - available) * 1000 + Math.max(0, 280 - cw) * 2
          + (region.side === (step === 2 && height >= 500 ? 'left' : 'right') ? 0 : region.side === 'bottom' ? 1 : 2);
        if (!best || cost < best.cost) best = { ...region, cw, available, reserve, cost };
      }
      // 极小窗口仍只使用机身外的最大空白带，说明文字在卡片内滚动。
      if (!best) {
        const region = regions.filter(r => r.width > 0 && r.height > 0).sort((a,b) => b.height * b.width - a.height * a.width)[0];
        best = { ...region, cw: Math.min(360, region.width), available: Math.max(40, region.height - panelHeight - 24), reserve: panelHeight + 24 };
      }
      card.style.width = `${best.cw}px`;
      card.classList.toggle('booth-guide-card-narrow', best.cw < 240);
      card.style.maxHeight = `${best.available}px`;
      const ch = card.offsetHeight;
      const cardX = best.left + (best.width - best.cw) / 2;
      const cardY = ['left','right'].includes(best.side)
        ? clamp(camera.top + 24, best.top, best.top + best.height - ch)
        : best.top + best.reserve;
      Object.assign(card.style, { left: `${cardX}px`, top: `${cardY}px`, visibility: 'visible' });
      const cardBox = { left: cardX, right: cardX + best.cw, top: cardY, bottom: cardY + ch };
      // 网页版固定排版；手机继续使用原有自适应算法。
      // 单根直线经过原有标题时仅裁掉文字附近的线段，保留文字清晰可见。
      const mask = marks.querySelector('mask');
      mask.replaceChildren();
      const maskRect = (r, fill) => {
        const node = document.createElementNS('http://www.w3.org/2000/svg','rect');
        for (const [key,value] of Object.entries({ x:r.left,y:r.top,width:r.width,height:r.height,fill })) node.setAttribute(key,value);
        mask.append(node);
      };
      maskRect(box(0,0,width,height),'white');
      if (desktop) for (const r of textRects) maskRect(expand(r,4),'black');
      const arranged = [];
      for (const i of order) {
        const target = targets[i], r = rects[i], label = target.labelNode;
        const lw = label.offsetWidth, lh = label.offsetHeight;
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        if (desktop) {
          const shutter = step === 2 && target.element.matches('.shutter-btn');
          const filter = step === 1 && target.element.matches('.filter-toggle');
          // 左侧统一加长留白；较窄的网页窗口只在触及视口边缘时收敛间距。
          const x = Math.max(edge,camera.left-64-lw);
          const y = shutter || filter ? camera.bottom+gap : cy-lh/2;
          Object.assign(target.mark.style,{left:`${x}px`,top:`${y}px`,width:`${lw}px`,height:`${lh}px`});
          target.mark.hidden = false;target.line.style.display = '';
          const start = [x+lw,y+lh/2];
          const end = shutter || filter ? [cx,r.bottom] : [r.left,cy];
          for (const [key,value] of Object.entries({x1:start[0],y1:start[1],x2:end[0],y2:end[1]})) target.line.setAttribute(key,value);
          continue;
        }
        const options = [];
        // 左右优先；窄屏使用上下留白，仍只生成单段直线。
        for (const side of [target.side, 'left', 'right', 'bottom', 'top']) {
          if (side === 'left' && camera.left >= lw + gap + edge) options.push({ left: camera.left-lw-gap, top: clamp(cy-lh/2,top,height-lh-edge), side });
          if (side === 'right' && width-camera.right >= lw+gap+edge) options.push({ left: camera.right+gap, top: clamp(cy-lh/2,top,height-lh-edge), side });
          if (side === 'bottom' && height-camera.bottom >= lh+gap+edge) options.push({ left: clamp(cx-lw/2,edge,width-lw-edge), top: camera.bottom+gap, side });
          if (side === 'top' && camera.top-top >= lh+gap) options.push({ left: clamp(cx-lw/2,edge,width-lw-edge), top: camera.top-lh-gap, side });
        }
        if (height-camera.bottom >= lh+gap+edge) {
          for (const left of [edge,width-edge-lw]) options.push({left,top:camera.bottom+gap,side:'bottom'});
        }
        if (target.side === 'right') {
          for (const offset of [12,20,32]) for (const extra of [0,32,64]) {
            options.push({left:camera.left-gap-lw-extra,top:r.bottom+offset,side:'left'});
            options.push({left:camera.right+gap+extra,top:r.bottom+offset,side:'right'});
          }
        }
        // 优选位置冲突时，只在外侧空白带平移标签，不允许移入机身。
        const variants = options.flatMap((option, index) => [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7,8,-8].map(n => {
          const vertical = ['left','right'].includes(option.side);
          const box = { left: option.left + (vertical ? 0 : n * (lw + spacing.labels)), top: option.top + (vertical ? n * (lh + spacing.labels) : 0) };
          box.right = box.left + lw;box.bottom = box.top + lh;
          const outside = box.left >= edge && box.right <= width - edge && box.top >= top && box.bottom <= height - edge && overlap(box, expand(camera,gap-1)) === 0;
          const collision = [expand(cardBox,spacing.labels), ...obstacles, ...arranged.map(b => expand(b,spacing.labels))]
            .reduce((sum,b) => sum + overlap(box,b),0);
          const start = target.side === 'left' && box.top > r.bottom ? [box.left,box.top] : target.side === 'left' && box.bottom < r.top ? [box.left,box.bottom] : target.side === 'right' && box.top > r.bottom
            ? [clamp(cx,box.left,box.right),box.top] : boundary(box,[cx,cy]);
          const end = target.side === 'left' && (box.bottom < r.top || box.top > r.bottom) ? [r.left,cy] : target.side === 'right' ? [cx,r.bottom] : boundary(r,[(box.left+box.right)/2,(box.top+box.bottom)/2]);
          const avoid = [cardBox, ...obstacles, root.querySelector('.cam-video-box').getBoundingClientRect(),
            ...arranged, ...[...root.querySelectorAll('.key-btn,.shutter-btn,.filter-toggle')]
              .filter(e => e !== target.element && !target.element.contains(e)).map(e => e.getBoundingClientRect())];
          const blocked = (target.side === 'right' && start[1] < r.bottom+12) || avoid.some(r => hits(start,end,r));
          const length = Math.hypot(end[0]-start[0],end[1]-start[1]);
          return { ...box, start, end, side: option.side,
            cost: (!outside || collision || blocked ? 1e12 : 0) + index * 80 + Math.abs(n)*8 + length*.05 };
        })).sort((a,b) => a.cost - b.cost);
        const chosen = variants[0];
        target.mark.hidden = !chosen || chosen.cost >= 1e12;
        target.line.style.display = target.mark.hidden ? 'none' : '';
        if (target.mark.hidden) continue;
        arranged.push(chosen);
        Object.assign(target.mark.style, { left: `${chosen.left}px`, top: `${chosen.top}px`, width: `${lw}px`, height: `${lh}px` });
        const [start,end] = [chosen.start,chosen.end];
        for (const [key,value] of Object.entries({ x1:start[0], y1:start[1], x2:end[0], y2:end[1] })) target.line.setAttribute(key,value);

      }
    }
    frame = requestAnimationFrame(position);
  }
  function render() {
    const current = steps[step];
    dialog.dataset.step = String(step + 1);
    card.innerHTML = `<div class="booth-guide-step" aria-live="polite">STEP ${String(step + 1).padStart(2, '0')} / 03</div>
      <h2 id="booth-guide-title"></h2><p id="booth-guide-copy"></p>
      <nav class="booth-guide-actions" aria-label="引导操作">
        <button type="button" data-guide="skip">跳过</button>
        <span class="booth-guide-spacer"></span>
        <button type="button" data-guide="previous" ${step === 0 ? 'disabled' : ''}>上一步</button>
        <button type="button" data-guide="next">${step === 2 ? '开始拍摄' : '下一步'}</button>
      </nav>`;
    card.querySelector('h2').textContent = current.title;
    card.querySelector('p').textContent = current.copy;
    marks.replaceChildren();
    const wires = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    wires.classList.add('booth-guide-wires');wires.setAttribute('width','100%');wires.setAttribute('height','100%');
    const defs = document.createElementNS('http://www.w3.org/2000/svg','defs');
    const mask = document.createElementNS('http://www.w3.org/2000/svg','mask');
    mask.id = 'booth-guide-text-clearance';mask.setAttribute('maskUnits','userSpaceOnUse');
    // 使用完整视口，确保较长的竖线也受原有文字避让约束。
    mask.setAttribute('x','0');mask.setAttribute('y','0');mask.setAttribute('width','100%');mask.setAttribute('height','100%');
    defs.append(mask);wires.append(defs);
    marks.append(wires);
    targets = current.targets.filter(t => t.element).map(target => {
      const mark = document.createElement('div');
      mark.className = `booth-guide-mark${target.quiet ? ' booth-guide-mark-quiet' : ''}`;
      const labelNode = document.createElement('span');
      labelNode.className = 'booth-guide-label';
      labelNode.textContent = target.label;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');line.classList.add('booth-guide-line');
      line.setAttribute('mask','url(#booth-guide-text-clearance)');
      wires.append(line);mark.append(labelNode);marks.append(mark);
      return { ...target, mark, labelNode, line };
    });
    card.querySelector('[data-guide="skip"]').onclick = close;
    card.querySelector('[data-guide="previous"]').onclick = () => { if (step > 0) { step--; render(); } };
    card.querySelector('[data-guide="next"]').onclick = () => { if (step === 2) close(); else { step++; render(); } };
    card.classList.remove('booth-guide-fade');
    void card.offsetWidth;
    card.classList.add('booth-guide-fade');
    signature = '';
    card.querySelector('[data-guide="next"]').focus({ preventScroll: true });
  }
  function open() {
    if (disposed || dialog.open) return;
    previousFocus = document.activeElement;
    step = 0; render();
    dialog.showModal();
    help.setAttribute('aria-expanded', 'true');
    cancelAnimationFrame(frame);position();
    card.querySelector('[data-guide="next"]').focus({ preventScroll: true });
  }
  function close() {
    if (!dialog.open) return;
    dialog.close(); cancelAnimationFrame(frame);
    help.setAttribute('aria-expanded', 'false');
    const target = previousFocus?.isConnected && previousFocus !== document.body ? previousFocus
      : root.querySelector('.shutter-btn:not(:disabled)') ?? help;
    target.focus({ preventScroll: true });
  }
  // 原生 showModal 会使页面 inert；额外拦截外部键盘/程序化点击，避免空格快门穿透。
  function guard(event) {
    if (dialog.open && !dialog.contains(event.target)) {
      event.preventDefault();event.stopImmediatePropagation();
    }
  }
  help.addEventListener('click', open);
  dialog.addEventListener('cancel', event => { event.preventDefault();close(); });
  for (const type of ['click', 'pointerdown', 'keydown']) window.addEventListener(type, guard, true);
  frame = requestAnimationFrame(open); // 每次 mount 都从第一步开始；不持久化访问状态。
  return {
    open,
    destroy() {
      disposed = true;cancelAnimationFrame(frame);
      for (const type of ['click', 'pointerdown', 'keydown']) window.removeEventListener(type, guard, true);
      if (dialog.open) dialog.close();
      dialog.remove();help.remove();
    },
  };
}

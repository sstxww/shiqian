'use strict';

function paintIcon(canvas) {
  const kind = canvas.dataset.icon;
  canvas.width = canvas.height = 120;
  const ctx = canvas.getContext('2d');
  ctx.scale(5, 5);
  ctx.lineWidth = 1.9;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = getComputedStyle(canvas).color;
  const stroke = d => ctx.stroke(new Path2D(d));
  function fill(color, d) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  }
  function dot(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  switch (kind) {
    case 'brand':
      fill('#175e50', 'M6 0H18Q24 0 24 6V18Q24 24 18 24H6Q0 24 0 18V6Q0 0 6 0');
      dot(12, 9.7, 5.8, '#ffca67');
      fill('#fff9df', 'M3.5 12Q4.3 11 6 12L10 14.5Q11 15 11.5 14.5L18.8 8.5Q20 7.8 20.6 8.8Q21 9.5 20.5 10.5L12.5 19.5Q11 21 9.5 19.5L3.5 13.7Q2.8 13 3.5 12');
      break;
    case 'star':
      fill('#f18a2c', 'M12 2C13 8 14 10 21.5 11.8Q22.4 12 21.5 12.5C14.5 14 13.4 16.2 12 22C10.3 16 9.1 14.4 2 12C9 10.3 10.4 9 12 2Z');
      fill('#ffc448', 'M18.8 0L20 3.5L23.5 4.5L20 5.7L18.8 9L17.6 5.7L14.3 4.5L17.6 3.4Z');
      break;
    case 'fish':
      fill('#3475cb', 'M1 12Q8.4 1.6 17.7 9.8L23 6.6V17.4L17.7 14.2Q8.3 22.4 1 12');
      dot(7, 11.1, 1.35, 'white');
      fill('#73b5f8', 'M10 13Q13 14 15.5 12.5Q14 16 10 16Z');
      break;
    case 'infinity':
      ctx.strokeStyle = '#7254bf';
      ctx.lineWidth = 3.1;
      stroke('M12 12C9 7 7 5 4 7C0 9 1 18 6 17C11 17 13 7 18 7C24 7 23 17 18 17C15 17 13 14 12 12');
      ctx.strokeStyle = '#14a4ae';
      stroke('M6 17C11 17 13 7 18 7');
      break;
    case 'planet':
      dot(12, 12, 7.2, '#5574ef');
      ctx.strokeStyle = '#8eb6ff';
      ctx.lineWidth = 1.8;
      stroke('M4 12C-8 25 32 8 19 8');
      dot(19.5, 4, 1.7, '#ffa53f');
      break;
    case 'leaf':
      fill('#3b9674', 'M4 18C-2 7 15 6 21 2Q23 24 6 20L16 9Z');
      ctx.strokeStyle = '#33765d';
      stroke('M3 22L11 14');
      break;
    case 'flow':
      fill('#0c939c', 'M2 6Q2 3 5 3H19Q22 3 22 6V15Q22 18 19 18H10L5 22V18Q2 18 2 15Z');
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.1;
      stroke('M7 8H17M7 13H12');
      dot(17, 13, 1.6, '#ffd371');
      break;
    case 'wallet': stroke('M20 8H5A2.5 2.5 0 0 1 5 3H18V8M2.5 5.5V18Q2.5 21 5.5 21H20V17M20 8V12M21 12H16A2.5 2.5 0 0 0 16 17H21Z'); break;
    case 'refresh': stroke('M20.5 4V10H14.5M3.5 20V14H9.5M4.1 9A8.4 8.4 0 0 1 19.9 9.2M19.9 15A8.4 8.4 0 0 1 4.1 14.8'); break;
    case 'enter': stroke('M8 4L16 12L8 20'); break;
    case 'compass':
      dot(12, 12, 10, '#267bb0');
      dot(12, 12, 8, '#eaf9ff');
      fill('#ee8344', 'M17 6L14 14L10 10Z');
      fill('#226992', 'M7 18L10 10L14 14Z');
      dot(12, 12, 1.25, 'white');
      break;
    case 'route':
      ctx.strokeStyle = '#58517d';
      ctx.lineWidth = 2.7;
      stroke('M3 17H9Q12 17 12 14V9Q12 6 15 6H21M17 2L21 6L17 10M7 13L3 17L7 21');
      break;
    case 'settings':
      stroke('M3 6H8M12 6H21M3 12H13M17 12H21M3 18H6M10 18H21');
      [ [10,6], [15,12], [8,18] ].forEach(([x,y]) => {
        ctx.beginPath(); ctx.arc(x,y,2.1,0,Math.PI*2); ctx.stroke();
      });
      break;
    case 'history': stroke('M3 5V10H8M3.3 9.5A9 9 0 1 1 4.5 17M12 7V12L15.5 14'); break;
    case 'sun':
      stroke('M12 7A5 5 0 1 0 12.01 7M12 1.5V4M12 20V22.5M1.5 12H4M20 12H22.5M4.5 4.5L6.4 6.4M17.6 17.6L19.5 19.5M4.5 19.5L6.4 17.6M17.6 6.4L19.5 4.5');
      break;
    case 'check': stroke('M12 2.5A9.5 9.5 0 1 1 11.99 2.5M7.5 12L10.7 15.2L16.8 8.9'); break;
    case 'tick': ctx.lineWidth = 2.6; stroke('M5 12L10 17L19 7.5'); break;
    case 'plus': stroke('M5 12H19M12 5V19'); break;
    case 'close': stroke('M6 6L18 18M6 18L18 6'); break;
    case 'more': [5.5, 12, 18.5].forEach(y => dot(12, y, 1.65, ctx.strokeStyle)); break;
  }
}

function paintLandscape() {
  const ctx = document.getElementById('landscape').getContext('2d');
  const sky = ctx.createLinearGradient(250, 0, 950, 520);
  sky.addColorStop(0, '#fff2d5');
  sky.addColorStop(0.58, '#ffdfa3');
  sky.addColorStop(1, '#ffc486');
  const path = (color, d) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  };
  function circle(color, x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1100, 560);
  circle('rgba(255,245,190,.42)', 819, 221, 215);
  circle('rgba(255,245,190,.64)', 819, 221, 170);
  const sun = ctx.createLinearGradient(0, 93, 0, 335);
  sun.addColorStop(0, '#ff9450');
  sun.addColorStop(1, '#ffbf50');
  circle(sun, 819, 221, 132);
  path('#fff8dd','M420 147Q424 128 460 127Q478 73 542 115Q588 111 601 147Z M895 198Q914 176 952 177Q997 108 1053 164Q1088 158 1110 188V198Z');
  path('#fff0ca','M608 250Q620 227 664 230Q701 176 747 224Q791 221 800 250Z');
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#615c37';
  ctx.stroke(new Path2D('M531 200Q552 198 566 215Q571 192 593 185M602 154Q614 155 625 167Q630 151 643 150M490 242Q505 241 514 252Q518 238 528 236'));
  path('#ecb270','M290 458Q423 358 539 343T734 314Q837 308 924 266T1100 255V560H290Z');
  path('#99b597','M362 457Q537 286 689 364Q752 391 868 343Q1026 273 1100 293V560H362Z');
  path('#5c9988','M260 498Q441 345 586 405T886 392Q1051 281 1100 314V560H260Z');
  function pine(x, y, h, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(h / 100, h / 100);
    path(color, 'M-2 0V-16L-21-14L-12-31L-18-29L-9-51L-14-49L0-100L14-49L9-51L18-29L12-31L21-14L2-16V0Z');
    ctx.restore();
  }
  [[541,438,78],[561,449,125],[603,445,88],[938,388,132],[978,371,91],[1015,361,155],[1075,364,195]].forEach(t => pine(...t, '#377a70'));
  path('#7ba665','M258 550C463 489 588 473 776 419Q989 353 1100 357V560H258Z');
  path('#bad478','M330 560Q589 409 908 423Q1048 430 1100 399V560Z');
  // A cottage on the ridge, with the path leading down to the bottom edge.
  path('#f7d087', 'M698 361H780V428H698Z');
  path('#fff1c8', 'M775 361L820 311L862 362V425H775Z');
  path('#e16f42', 'M670 368L723 304H823L774 368Z');
  path('#af4f32', 'M767 368L818 302H826L873 365H858L821 318L782 368Z');
  path('#804833', 'M809 425V394A11 11 0 0 1 831 394V425Z M720 383H736V402H720Z M745 383H761V402H745Z');
  circle('#985031', 821, 354, 7);
  path('#a85838', 'M737 316V281H757V316Z M733 279H761V287H733Z');
  circle('#fff4d4', 744, 260, 8);
  circle('#fff4d4', 732, 242, 11);
  path('#ffedb6','M807 425C789 443 940 430 921 462C902 495 673 510 835 560H666C571 500 840 490 881 462C897 450 774 451 810 425Z');
  pine(663, 445, 132, '#216555');
  pine(629, 462, 104, '#32795c');
  path('#398063', 'M0 493Q97 456 254 491T527 464Q616 442 718 492Q567 513 592 560H0Z');
  path('#1c6253', 'M0 524Q108 493 261 527Q423 560 537 510L605 560H0Z M890 560Q1031 473 1100 472V560Z');
  [[1094,516,223],[1050,511,195],[985,529,115],[1007,517,171],[936,549,98],[420,533,95],[455,506,61],[486,510,98],[361,540,48]].forEach(t => pine(...t, '#1c6253'));
  [[266,509],[301,523],[201,499],[566,493],[540,500],[73,496],[942,451],[966,444],[906,505],[871,530],[96,500]].forEach(t => circle('#ffe7a6', ...t, 4));
}
paintLandscape();
document.querySelectorAll('canvas[data-icon]').forEach(paintIcon);

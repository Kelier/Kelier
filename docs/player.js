"use strict";
(() => {
    const movie = document.querySelector('video'), canvas = document.querySelector('canvas');
    const play = document.querySelector('#play'), go = document.querySelector('#go'), sound = document.querySelector('#sound');
    const bar = document.querySelector('#timeline'), clock = document.querySelector('#clock');
    const chapters = Array.from(document.querySelectorAll('#chapters button'));
    const STARTS = [0, 6.5, 11.5, 14.5];
    let current = -1;
    const controls = Array.from(document.querySelectorAll('#fx button'));
    const poster = new Image();
    poster.src = 'assets/poster.jpg';
    let live = false, pressed = false, x = .5, y = .5, cx = .5, cy = .5, fx = 0, level = 0, burst = 0;
    const VERT = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2(.5+.5*p.x,.5-.5*p.y);gl_Position=vec4(p,0.,1.);}';
    const FRAG = `
precision highp float;
uniform sampler2D src;
uniform vec2 focus;
uniform float time,level,fx;
varying vec2 uv;
vec2 mirrored(vec2 u){return 1.-abs(mod(u,2.)-1.);}
vec3 sampleAt(vec2 u){return texture2D(src,mirrored(u)).rgb;}
mat2 rotate2(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float hash(float a){return fract(sin(a*23.745)*34978.23);}
void main(){
 vec2 ratio=vec2(1.77778,1.);
 vec2 p=(uv-focus)*ratio;
 float r=length(p);
 vec2 q=uv;
 float chroma=0.;
 if(level>.001){
  if(fx<.5){
   float spiral=exp(-2.8*r)*level;
   float scale=1.-.71*spiral+.041*sin(38.*r-time*15.)*spiral;
   q=focus+rotate2(spiral*(2.6+.87*sin(time*3.)))*p*scale/ratio;
   chroma=.016*spiral;
  }else if(fx<1.5){
   float a=atan(p.y,p.x)+.42*time;
   float slice=.785398;
   a=abs(mod(a,slice)-.5*slice);
   vec2 m=vec2(cos(a),sin(a))*r;
   vec2 target=focus+rotate2(time*.6)*m*(1.55+.5*sin(time*2.))/ratio;
   q=mix(uv,target,level);
   chroma=.004*level;
  }else{
   float n=floor(uv.y*55.)+floor(time*25.)*87.;
   float k=hash(n);
   float power=level*(.17+.83*exp(-6.*abs(p.y)));
   q.x+=power*((k-.5)*.59+.05*sin(uv.y*82.+time*28.)+.16*(focus.x-.5));
   q.y+=power*.025*floor(hash(n+3.)*6.);
   chroma=power*(.008+.064*hash(n+1.));
  }
 }
 vec3 rgb=sampleAt(q);
 if(chroma>.0001){rgb.r=sampleAt(q+vec2(chroma,0.)).r;float ghost=sampleAt(q-vec2(chroma,0.)).r;
 float val=sampleAt(q).g;
 float edge=max(0.,rgb.r-ghost);
 rgb=vec3(max(sampleAt(q).r,edge),val*(1.-edge*.8),sampleAt(q).b*(1.-edge*.8));}
 gl_FragColor=vec4(rgb,1.);
}`;
    /** 使用显卡对视频纹理实时采样，兼容无显卡的平面画布 */
    function createPainter() {
        const gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true });
        if (!gl) {
            const g = canvas.getContext('2d');
            return (src, now) => {
                g.drawImage(src, 0, 0, 1280, 720);
                if (level < .001)
                    return;
                g.save();
                g.translate(cx * 1280, cy * 720);
                if (fx === 0) {
                    g.rotate(Math.sin(now * 4) * .3 * level);
                    g.scale(1 + level, 1 + level);
                    g.drawImage(src, -cx * 1280, -cy * 720, 1280, 720);
                }
                if (fx === 1)
                    for (const i of [-1, 1])
                        for (const j of [-1, 1]) {
                            g.save();
                            g.scale(i, j);
                            g.drawImage(src, 0, 0, 920, 600);
                            g.restore();
                        }
                if (fx === 2)
                    for (let i = 0; i < 72; i++) {
                        g.drawImage(src, 0, i * 10, 1280, 10, level * 147 * Math.sin(i * i + now * 31) - cx * 1280, i * 10 - cy * 720, 1280, 10);
                    }
                g.restore();
            };
        }
        const pr = gl.createProgram();
        for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
            const sh = gl.createShader(type);
            gl.shaderSource(sh, code);
            gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
                throw Error(gl.getShaderInfoLog(sh) ?? '着色器错误');
            gl.attachShader(pr, sh);
        }
        gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS))
            throw Error('特效程序加载失败');
        gl.useProgram(pr);
        const pos = gl.getAttribLocation(pr, 'p');
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(pos);
        gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
            gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
            gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
        const [focus, time, amp, effect] = ['focus', 'time', 'level', 'fx'].map(n => gl.getUniformLocation(pr, n));
        return (src, now) => {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
            gl.uniform2f(focus, cx, cy);
            gl.uniform1f(time, now);
            gl.uniform1f(amp, level);
            gl.uniform1f(effect, fx);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
    }
    const main = document.querySelector('main');
    const nativeMode = document.querySelector('#native');
    const message = document.querySelector('#status');
    let interactive = false;
    let paint;
    /** 普通播放始终使用同一个视频，切换时保留音量和进度 */
    function setMode(enabled) {
        interactive = enabled;
        main.classList.toggle('interactive', enabled);
        movie.controls = !enabled;
        canvas.classList.remove('active');
        nativeMode.textContent = enabled ? '普通播放' : '交互播放';
        pressed = false;
        level = 0;
        burst = 0;
    }
    /** 特效初始化或渲染异常时，仍可使用原生播放控件 */
    function fallback() {
        setMode(false);
        nativeMode.hidden = true;
        message.textContent = '已切换为普通播放。';
    }
    try {
        paint = createPainter();
        nativeMode.hidden = false;
        setMode(true);
    }
    catch {
        fallback();
    }
    nativeMode.onclick = () => setMode(!interactive);
    movie.addEventListener('error', () => {
        fallback();
        message.textContent = '视频加载失败，可从 GitHub 下载 MP4。';
    });
    movie.addEventListener('playing', () => {
        live = true;
        go.hidden = true;
        play.textContent = '暂停';
        message.textContent = '';
    });
    movie.addEventListener('pause', () => { play.textContent = '播放'; });
    if (movie.error) {
        fallback();
        message.textContent = '视频加载失败，可从 GitHub 下载 MP4。';
    }
    /** 更新播放位置，暂停时仍允许操纵静帧 */
    function tick(ms) {
        cx += (x - cx) * .26;
        cy += (y - cy) * .26;
        level += ((pressed || ms < burst ? 1 : 0) - level) * .18;
        // 常规播放由浏览器直接显示，仅在触发特效时叠加画布。
        const effectSource = live && movie.readyState >= 2 ? movie : poster.naturalWidth ? poster : null;
        if (interactive && level > .001 && paint && effectSource) {
            try {
                paint(effectSource, ms / 1000);
                canvas.classList.add('active');
            }
            catch {
                fallback();
            }
        }
        else
            canvas.classList.remove('active');
        if (live && !movie.seeking)
            bar.value = String(movie.currentTime);
        const panel = STARTS.filter(start => movie.currentTime >= start).length - 1;
        if (panel !== current) {
            current = panel;
            chapters.forEach((button, i) => button.setAttribute("aria-current", String(i === panel)));
        }
        clock.textContent = movie.currentTime.toFixed(2).padStart(5, '0') + ' / 24.00';
        requestAnimationFrame(tick);
    }
    /** 激活当前特效并短暂预演 */
    function mode(i) {
        fx = i;
        burst = performance.now() + 480;
        controls.forEach((v, j) => v.setAttribute('aria-pressed', String(j === fx)));
    }
    /** 切换有声播放 */
    async function toggle() {
        if (movie.paused) {
            message.textContent = '正在载入…';
            try {
                await movie.play();
            }
            catch {
                setMode(false);
                message.textContent = '请尝试普通播放，或从 GitHub 下载 MP4。';
            }
        }
        else {
            movie.pause();
            play.textContent = '播放';
        }
    }
    /** 选择章节时从该节开头继续播放 */
    chapters.forEach((button, i) => button.onclick = async () => {
        movie.currentTime = STARTS[i];
        burst = 0;
        level = 0;
        if (movie.paused)
            await toggle();
    });
    controls.forEach((v, j) => v.onclick = () => mode(j));
    play.onclick = go.onclick = toggle;
    bar.oninput = () => { live = true; go.hidden = true; movie.currentTime = Number(bar.value); };
    sound.onclick = () => { movie.muted = !movie.muted; sound.textContent = movie.muted ? '开声音' : '静音'; };
    document.querySelector('#reset').onclick = () => { movie.currentTime = 0; level = 0; burst = 0; };
    /** 将触控位置转换为纹理坐标 */
    function move(e) {
        const b = canvas.getBoundingClientRect();
        x = Math.min(1, Math.max(0, (e.clientX - b.x) / b.width));
        y = Math.min(1, Math.max(0, (e.clientY - b.y) / b.height));
    }
    canvas.onpointerdown = async (e) => { canvas.setPointerCapture(e.pointerId); move(e); pressed = true; if (!live)
        await toggle(); };
    canvas.onpointermove = move;
    canvas.onlostpointercapture = () => { pressed = false; };
    document.onkeydown = async (e) => {
        if (!interactive || e.repeat || e.metaKey || e.ctrlKey || e.altKey)
            return;
        if (e.code === 'Enter' && document.activeElement instanceof HTMLButtonElement)
            return;
        if (e.code === 'Space' || e.code === 'Enter') {
            e.preventDefault();
            await toggle();
        }
        if (['1', '2', '3'].includes(e.key))
            mode(Number(e.key) - 1);
    };
    requestAnimationFrame(tick);
})();

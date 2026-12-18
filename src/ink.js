import * as T from 'three'

// The dot screen follows the viewport, so adjacent links share one pattern.
// All shader colors below are in display space.
export const pixels = { value: 1 }
// Four carton bases and the vacuum pad cast soft shadows on surfaces below.
export const footprints = Array.from({ length: 5 }, () => new T.Vector4())
export function paint(color, contrast = 0.24, detail = 1) {
  return new T.ShaderMaterial({
    uniforms: {
      base: { value: new T.Color(color).convertLinearToSRGB() },
      contrast: { value: contrast },
      detail: { value: detail },
      pixels,
      footprints: { value: footprints },
    },
    vertexShader: `
      varying vec3 n;
      varying vec3 world;
      void main() {
        n = normalMatrix * normal;
        world = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec3 n;
      varying vec3 world;
      uniform vec3 base;
      uniform vec4 footprints[5];
      float contactShadow() {
        float shade = 0.;
        for (int i = 0; i < 5; ++i) {
          vec4 pose = footprints[i];
          float gap = pose.y - world.y;
          if (gap < -.005 || gap > 2.) continue;
          vec2 v = world.xz - pose.xz;
          float c = cos(pose.w), s = sin(pose.w);
          vec2 size = i == 4 ? vec2(.52,.34) : vec2(.90,.664);
          vec2 edge = abs(mat2(c,s,-s,c)*v) - size;
          float blur = .17 + .38 * gap;
          float occlusion = 1. - smoothstep(-blur, blur, max(edge.x,edge.y));
          shade = max(shade, occlusion / (1. + 1.75*gap));
        }
        return shade;
      }
      uniform float contrast, detail, pixels;
      float halftone(float shade) {
        float spacing = pixels * detail;
        vec2 screen = mat2(.8660254,.5,-.5,.8660254)*gl_FragCoord.xy / spacing;
        float radius = .49*sqrt(shade);
        float aa = .56 / spacing;
        return (1.-smoothstep(radius-aa,radius+aa,length(fract(screen)-.5)))*smoothstep(0.,.07,shade);
      }
      void main() {
        vec3 N = normalize(n);
        vec3 L = normalize(vec3(-.56,.86,.54));
        float light = dot(N,L);
        float shine = pow(max(0.,dot(N,normalize(L+vec3(0.,0.,1.)))),32.);
        float edge = 1.-smoothstep(.08,.46,N.z);
        float shade = clamp(.62-.79*light+.24*edge,0.,1.);
        vec3 color = base * (.86+.24*light-.17*edge) + .085*shine;
        color = mix(color,vec3(.07,.14,.24),contrast*halftone(shade));
        if (world.y < 4. && (vec4(N,0.)*viewMatrix).y > .85)
          color *= 1. - .52*contactShadow();
        gl_FragColor = vec4(color,1.);
      }
    `,
  })
}

// A transparent floor lets the site's theme show through both the live
// canvas and the static WebGL fallback, even when playback is paused.
// The layout places the shadows: the robot base in world units, the scene
// scale, and the pallet and conveyor centres in mm relative to the base.
export function floor({ origin, scale, pallet, conveyor }) {
  const block = { value: new T.Vector3() }
  // The plane is rotated onto the ground, so its local y is world -z.
  const local = (x, z) => ({ value: new T.Vector2(x, -z) })
  const material = new T.ShaderMaterial({
    uniforms: {
      block,
      base: local(origin.x, origin.z),
      scale: { value: scale },
      deckCenter: local(pallet.x / 1000, pallet.z / 1000),
      beltCenter: local(conveyor.x / 1000, conveyor.z / 1000),
    },
    vertexShader: `
      varying vec2 p;
      varying vec3 screen;
      void main() {
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        screen = gl_Position.xyw;
      }
    `,
    fragmentShader: `
      varying vec2 p;
      varying vec3 screen;
      uniform vec3 block;
      uniform vec2 base, deckCenter, beltCenter;
      uniform float scale;
      float shadow(vec2 offset, vec2 size) {
        vec2 v = offset / size;
        return exp(-dot(v,v));
      }
      void main() {
        vec2 g = p * 1.05;
        vec2 lines = abs(fract(g - .5) - .5) / fwidth(g);
        float grid = 1. - smoothstep(0., 1.45, min(lines.x,lines.y));
        vec2 b = p - base;
        float shade = .76*shadow(b,vec2(.65)) + .18*shadow(b-vec2(.31,.12),vec2(.98,.46));
        // World-space contact shadows at the foot, pallet runners and belt legs.
        vec2 m = b/scale;
        vec2 deck = max(abs(m-deckCenter)-vec2(.59,.39),0.);
        vec2 belt = abs(m-beltCenter);
        shade += .37*shadow(deck,vec2(.05))
               + .12*shadow(deck,vec2(.14))
               + .21*shadow(max(belt-vec2(.17,.58),0.),vec2(.13))
               + .59*shadow(belt-vec2(.217,.526),vec2(.05))
               + block.z*shadow(p-block.xy,vec2(1.1));
        // Fade gently into the page at the horizon and foreground.
        vec2 uv = screen.xy / screen.z;
        float gridFade = 1. - smoothstep(5.,19.,length(p));
        float fade = 1. - smoothstep(.85,1.,abs(uv.y));
        float alpha = fade * min(.88,shade + .18*grid*gridFade);
        vec3 color = mix(vec3(.5,.58,.68),vec3(.09,.15,.22),smoothstep(0.,.28,shade));
        gl_FragColor = vec4(color*alpha,alpha);
      }
    `,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(40, 40), material)
  mesh.rotation.x = -Math.PI / 2
  return { mesh, block: block.value }
}

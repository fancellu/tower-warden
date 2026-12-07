import * as THREE from 'three';

export function createHardlightShieldMaterial(color = '#00ffd5'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uIntegrity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntegrity;

      void main() {
        vec2 grid = abs(fract(vUv * 5.0 - 0.5) - 0.5) / fwidth(vUv * 5.0);
        float line = min(grid.x, grid.y);
        float hexBorder = 1.0 - min(line, 1.0);

        float scan = 0.5 + 0.5 * sin(vUv.y * 24.0 - uTime * 4.5);
        float edge = max(
          smoothstep(0.45, 0.5, abs(vUv.x - 0.5)),
          smoothstep(0.45, 0.5, abs(vUv.y - 0.5))
        );
        float alpha = (0.18 + hexBorder * 0.35 + scan * 0.1 + edge * 0.45) * (0.35 + 0.65 * uIntegrity);
        gl_FragColor = vec4(uColor * 1.3, alpha);
      }
    `,
  });
}

export function createFluidPoolMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color('#00f0ff') },
      uColorB: { value: new THREE.Color('#ff2a85') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;

      void main() {
        float w1 = sin(vUv.x * 12.0 + uTime * 3.0) * cos(vUv.y * 12.0 - uTime * 2.4);
        vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * w1);
        float alpha = 0.68 + 0.22 * w1;
        gl_FragColor = vec4(col * 1.9, alpha);
      }
    `,
  });
}

/** Hologram: fresnel rim, rolling scanlines, flicker and occasional slice glitches. Additive. */
export function createHologramMaterial(colorA = '#4cf6ff', colorB = '#ff4ecd'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uMinY: { value: -3.5 },
      uMaxY: { value: 1.2 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying float vY;
      void main() {
        vec3 p = position;
        float slice = step(0.985, sin(p.y * 9.0 + floor(uTime * 7.0) * 1.7));
        p.x += slice * 0.18 * sin(uTime * 40.0);
        vY = p.y;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vViewPos = mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uMinY;
      uniform float uMaxY;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying float vY;
      void main() {
        float fres = pow(1.0 - abs(dot(normalize(vNormalV), normalize(-vViewPos))), 2.2);
        float scan = 0.55 + 0.45 * step(0.45, fract(vY * 5.0 - uTime * 1.2));
        float sweep = smoothstep(0.08, 0.0, abs(fract(uTime * 0.25) - (vY - uMinY) / (uMaxY - uMinY)));
        float flicker = 0.85 + 0.15 * sin(uTime * 37.0) * sin(uTime * 13.0);
        vec3 col = mix(uColorB, uColorA, smoothstep(uMinY, uMaxY, vY));
        float a = (0.03 + fres * 0.55) * scan * flicker + sweep * 0.25;
        gl_FragColor = vec4(col * a * 0.55, 1.0);
      }
    `,
  });
}

/** Volumetric-looking light cone (searchlights, projector beams). Use on an open cylinder whose uv.y runs base -> tip. */
export function createLightBeamMaterial(color = '#bfe9ff', strength = 0.35): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uStrength: { value: strength },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        // Bright through the core of the cone, soft at the silhouette, fading toward the far end
        float facing = pow(abs(dot(normalize(vNormalV), normalize(-vViewPos))), 1.6);
        float along = pow(1.0 - vUv.y, 1.4);
        float dust = 0.85 + 0.15 * sin(vUv.y * 40.0 - uTime * 2.0 + vUv.x * 12.0);
        float a = facing * along * dust * uStrength;
        gl_FragColor = vec4(uColor * a, 1.0);
      }
    `,
  });
}

/** Endless vaporwave perspective grid for the city floor far below the diorama (fogged). */
export function createHorizonGridMaterial(lineColor = '#ff2a85', majorColor = '#4cf6ff'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uLine: { value: new THREE.Color(lineColor) },
        uMajor: { value: new THREE.Color(majorColor) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform vec3 uLine;
      uniform vec3 uMajor;
      varying vec3 vWorld;
      float gridLine(vec2 p, float spacing) {
        vec2 g = abs(fract(p / spacing - 0.5) - 0.5) / fwidth(p / spacing);
        return 1.0 - min(min(g.x, g.y), 1.0);
      }
      void main() {
        vec2 p = vWorld.xz;
        float minor = gridLine(p, 4.0);
        float major = gridLine(p + vec2(0.0, uTime * 3.0), 20.0);
        float pulse = 0.75 + 0.25 * sin(uTime * 0.8 + length(p) * 0.05);
        vec3 col = vec3(0.03, 0.015, 0.07);
        col += uLine * minor * 0.9 * pulse;
        col += uMajor * major * 1.6;
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }
    `,
  });
}

/** Drifting smog layer: soft fbm noise, tinted by the city light below. Transparent, no depth write. */
export function createSmogMaterial(color = '#ff4ecd', opacity = 0.22, scale = 0.035): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uScale: { value: scale },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uScale;
      varying vec3 vWorld;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 p = vWorld.xz * uScale + vec2(uTime * 0.012, uTime * 0.007);
        float n = fbm(p + fbm(p * 0.7 - uTime * 0.01));
        float d = length(vWorld.xz - vec2(11.5));
        float fade = smoothstep(150.0, 70.0, d);
        float a = smoothstep(0.35, 0.85, n) * uOpacity * fade;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
}

/**
 * Final full-screen grade, run after OutputPass (display-referred values):
 * radial chromatic aberration, warm halation around highlights, cool-shadow / warm-highlight split tone,
 * lifted blacks, film grain, fine scanlines, a slow VHS tracking band, light leak and vignette.
 * uGlitch (0..1) adds tearing and extra aberration for big hits.
 */
export const RetroFilmShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uGlitch: { value: 0 },
    uIntensity: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uGlitch;
    uniform float uIntensity;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main() {
      vec2 uv = vUv;
      float k = uIntensity;

      // VHS tracking band rolling slowly down the frame, and glitch tearing
      float bandY = 1.0 - fract(uTime * 0.04);
      float band = smoothstep(0.03, 0.0, abs(uv.y - bandY));
      float rowNoise = hash(vec2(floor(uv.y * uResolution.y * 0.5), floor(uTime * 24.0))) - 0.5;
      uv.x += rowNoise * (band * 0.004 + uGlitch * 0.01) * k;
      float blockRow = floor(uv.y * 22.0);
      float blockR = hash(vec2(blockRow, floor(uTime * 20.0)));
      uv.x += step(blockR, uGlitch * 0.3) * (blockR - 0.15) * 0.06 * uGlitch;

      // Radial chromatic aberration
      vec2 dc = uv - 0.5;
      float r2 = dot(dc, dc);
      vec2 ca = dc * (0.0012 + r2 * 0.006 + uGlitch * 0.008) * k;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - ca).b;

      // Halation: warm red-orange glow bleeding around bright highlights
      vec2 px = 1.0 / uResolution;
      vec3 hal = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7853982;
        vec2 o = vec2(cos(a), sin(a)) * px * 5.0;
        hal += max(texture2D(tDiffuse, uv + o).rgb - 0.72, 0.0);
        hal += max(texture2D(tDiffuse, uv + o * 2.2).rgb - 0.72, 0.0) * 0.6;
      }
      hal /= 12.8;
      col += vec3(dot(hal, vec3(0.5, 0.35, 0.15))) * vec3(1.0, 0.32, 0.22) * 1.3 * k;

      // Split tone: cool cyan/blue shadows, warm amber/magenta highlights; lifted blacks
      float L = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(-0.015, 0.02, 0.06);
      vec3 highTint = vec3(0.05, 0.012, -0.02);
      col += mix(shadowTint, highTint, smoothstep(0.15, 0.75, L)) * k;
      col = mix(col, col * 0.94 + vec3(0.035, 0.02, 0.06), k);

      // Light leak drifting in from the top-right corner
      vec2 leakPos = vec2(1.08, 1.02 + 0.06 * sin(uTime * 0.13));
      float leak = smoothstep(0.75, 0.0, length((vUv - leakPos) * vec2(1.0, 1.4)));
      col += vec3(1.0, 0.35, 0.55) * leak * 0.07 * k;

      // Tracking band brightening, fine scanlines, grain, vignette
      col += band * 0.03 * k;
      float scan = 0.96 + 0.04 * sin(vUv.y * uResolution.y * 2.094);
      col *= mix(1.0, scan, k);
      float grain = hash(vUv * uResolution + fract(uTime * 7.13) * 91.7) - 0.5;
      col += grain * 0.045 * (1.0 - L * 0.5) * k;
      float vig = smoothstep(0.95, 0.35, length(dc * vec2(1.0, 0.85)));
      col *= mix(1.0, 0.7 + 0.3 * vig, k);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

/**
 * Vaporwave sliced sun, composited in screen space before bloom. The isometric camera never looks up, so
 * there is no sky to put a sun in; instead it glows through the smog: it is weighted by each pixel's fog
 * amount (from the depth buffer), so the board and near towers stand in front of it and the hazy city
 * far below lights up with it.
 */
export const HazeSunShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    cameraNear: { value: 0.5 },
    cameraFar: { value: 200 },
    uFogDensity: { value: 0.0105 },
    uAspect: { value: 1 },
    uCenter: { value: new THREE.Vector2(0.79, 0.8) },
    uRadius: { value: 0.2 },
    uTopColor: { value: new THREE.Color('#ffd166') },
    uBottomColor: { value: new THREE.Color('#ff006e') },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform float uFogDensity;
    uniform float uAspect;
    uniform vec2 uCenter;
    uniform float uRadius;
    uniform vec3 uTopColor;
    uniform vec3 uBottomColor;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec2 p = (vUv - uCenter) * vec2(uAspect, 1.0) / uRadius;
      float r = length(p);
      if (r > 2.6) { gl_FragColor = base; return; }

      float depth = texture2D(tDepth, vUv).x;
      float viewZ = -perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
      float fogF = 1.0 - exp(-uFogDensity * uFogDensity * viewZ * viewZ);
      // Fog toward the sun is lit by it: blend each pixel toward the sun by how much fog lies in front of it,
      // so far smog glows sun-coloured while nearer buildings stay as hazy silhouettes
      float through = smoothstep(0.15, 0.95, fogF);
      through *= through;

      // Disc: gradient top -> bottom, with the lower half sliced into widening bands
      float y = p.y * 0.5 + 0.5; // 0 bottom .. 1 top of the disc
      float disc = smoothstep(1.0, 0.97, r);
      if (y < 0.55) {
        float bands = sin(y * 26.0 - uTime * 0.4);
        float cut = mix(0.35, -0.75, y / 0.55);
        disc *= step(cut, bands);
      }
      vec3 sunCol = mix(uBottomColor, uTopColor, smoothstep(0.1, 0.9, y)) * 1.25;
      // Wide halo lighting up the surrounding smog
      float halo = exp(-max(r - 0.9, 0.0) * 1.6) * 0.35;
      vec3 col = mix(base.rgb, sunCol, disc * through);
      col += mix(uBottomColor, uTopColor, 0.4) * halo * through;
      gl_FragColor = vec4(col, base.a);
    }
  `,
};

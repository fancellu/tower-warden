import * as THREE from 'three';

export function createSlicedSunsetMaterial(topColor: string, bottomColor: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(topColor) },
      uBottomColor: { value: new THREE.Color(bottomColor) },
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
      uniform vec3 uTopColor;
      uniform vec3 uBottomColor;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float dist = length(p);
        if (dist > 1.0) discard;

        // Vaporwave horizontal scanline slices in the lower half of the sun
        float sliceY = vUv.y;
        if (sliceY < 0.55) {
          float bands = sin((sliceY * 26.0) - uTime * 0.4);
          float cutThreshold = mix(0.35, -0.75, sliceY / 0.55);
          if (bands < cutThreshold) discard;
        }

        vec3 col = mix(uBottomColor, uTopColor, smoothstep(0.1, 0.9, vUv.y));
        float edge = smoothstep(1.0, 0.92, dist);
        gl_FragColor = vec4(col * 1.15, edge * 0.95);
      }
    `,
  });
}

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

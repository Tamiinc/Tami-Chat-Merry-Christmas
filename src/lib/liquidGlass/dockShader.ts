export const DOCK_VERTEX_SHADER = `
  attribute vec2 aPosition;
  varying vec2 vUv;
  void main() {
    vUv = vec2(aPosition.x * 0.5 + 0.5, 0.5 - aPosition.y * 0.5);
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

/**
 * Unified Single-Pill Optical Liquid Glass Shader:
 * - Elevation ambient + contact soft shadows + subtle caustic bounce
 * - Full-bar transparent Liquid Glass with silky dual-ring blur, curved meniscus refraction,
 *   RGB chromatic dispersion, convex depth shading, Fresnel rim & outer hairline bevel
 * - ONE SINGLE morphing Liquid Glass pill centered at uLensCenter (no separate resting pill
 *   vs raised lens — eliminates double-layer "two jelly" artifacts permanently):
 *   - At uLensActive = 0: crisp translucent crystal capsule nestled inside the dock bar
 *   - At uLensActive = 1: lifted high-curvature optical magnifying lens with strong meniscus
 *     refraction, 5-tap spectral RGB dispersion, warm iridescent Fresnel rim & glossy crown
 * - Premultiplied alpha compositing for seamless integration over live DOM content
 */
export const DOCK_FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D uBgTex;

  uniform vec2 uCanvasSize;     // canvas CSS dimensions (w, h)
  uniform vec4 uCanvasViewport; // canvas rect in viewport CSS px (left, top, width, height)
  uniform vec4 uStripRect;      // captured backdrop strip in viewport CSS px (left, top, width, height)
  uniform vec4 uDockRect;       // dock capsule rect in canvas CSS px (x, y, w, h)

  uniform vec2 uLensCenter;     // unified pill/lens center in canvas CSS px
  uniform vec2 uLensSize;       // unified pill/lens size in canvas CSS px
  uniform float uLensActive;    // 0 = nestled capsule, 1 = lifted optical lens
  uniform float uRestX;         // kept for uniform compatibility (unused)
  uniform vec2 uRestSize;       // kept for uniform compatibility (unused)
  uniform float uShowRest;      // 1.0 when a tab is selected/visible, else 0.0
  uniform float uVelocity;      // horizontal spring velocity (px/s)

  uniform float uLightMode;     // 0.0 = dark theme, 1.0 = light theme
  uniform float uElevation;     // default 0.68
  uniform float uRefraction;    // default 0.92
  uniform float uBlur;          // default 0.34
  uniform float uTransparency;  // default 0.80

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + vec2(r);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  vec2 getNormal(vec2 p, vec2 b, float r) {
    float eps = 0.75;
    float dx = sdRoundedBox(p + vec2(eps, 0.0), b, r) - sdRoundedBox(p - vec2(eps, 0.0), b, r);
    float dy = sdRoundedBox(p + vec2(0.0, eps), b, r) - sdRoundedBox(p - vec2(0.0, eps), b, r);
    vec2 g = vec2(dx, dy);
    float l = length(g);
    return l > 0.0001 ? g / l : vec2(0.0);
  }

  vec2 dockToViewport(vec2 dockPos) {
    return uCanvasViewport.xy + (dockPos / max(uCanvasSize, vec2(1.0))) * uCanvasViewport.zw;
  }

  vec3 sampleBg(vec2 vpPos) {
    vec2 uv = (vpPos - uStripRect.xy) / max(uStripRect.zw, vec2(1.0));
    uv.y = 1.0 - uv.y;
    return texture2D(uBgTex, clamp(uv, vec2(0.002), vec2(0.998))).rgb;
  }

  // Silky dual-ring 25-tap Gaussian blur (eliminates pixel noise, ringing & speckles)
  vec3 sampleBgBlurred(vec2 vpPos, float radiusPx) {
    if (radiusPx < 0.4) return sampleBg(vpPos);
    vec3 sum = sampleBg(vpPos) * 0.12;
    float r1 = radiusPx * 0.46;
    float r2 = radiusPx * 0.96;

    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.78539816;
      vec2 o = vec2(cos(a), sin(a)) * r1;
      sum += sampleBg(vpPos + o) * 0.065;
    }

    for (int i = 0; i < 16; i++) {
      float a = float(i) * 0.39269908 + 0.19634954;
      vec2 o = vec2(cos(a), sin(a)) * r2;
      sum += sampleBg(vpPos + o) * 0.0225;
    }

    return sum;
  }

  vec3 saturateColor(vec3 c, float amount) {
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return mix(vec3(lum), c, amount);
  }

  // Scene refracted inside the unified Liquid Glass pill/lens
  vec3 sampleSceneInsideLens(vec2 pos, vec2 dockCenter, vec2 dockHalf, float dockR, float blurPx) {
    vec2 vpPos = dockToViewport(pos);
    vec3 bg = sampleBgBlurred(vpPos, blurPx * 0.42);
    bg = saturateColor(bg, 1.24);

    float dd = sdRoundedBox(pos - dockCenter, dockHalf, dockR);
    float insideDock = 1.0 - smoothstep(-1.2, 1.2, dd);

    vec3 glassTint = mix(vec3(0.11, 0.12, 0.16), vec3(0.96, 0.97, 1.0), uLightMode);
    float tintStrength = (1.0 - uTransparency) * 0.62;
    vec3 dockCol = mix(bg, glassTint, tintStrength * 0.68);
    float dockEdge = smoothstep(-2.8, 0.0, dd) * insideDock;
    dockCol += mix(vec3(0.16), vec3(0.26), uLightMode) * dockEdge * 0.30;

    return mix(bg, dockCol, insideDock);
  }

  void main() {
    vec2 pos = vUv * uCanvasSize;

    vec2 baseDockHalf = uDockRect.zw * 0.5;
    vec2 dockCenter = uDockRect.xy + baseDockHalf;

    // Proportional scale factor relative to the prototype capsule height
    float s = clamp(baseDockHalf.y / 54.0, 0.48, 1.0);

    // Subtle breath-in shrink on the outer bar only while the lens lifts
    float active = clamp(uLensActive, 0.0, 1.0);
    vec2 dockScale = vec2(mix(1.0, 0.955, active), mix(1.0, 0.92, active));
    vec2 dockHalf = baseDockHalf * dockScale;
    float dockR = dockHalf.y;

    float dd = sdRoundedBox(pos - dockCenter, dockHalf, dockR);

    // 1) ELEVATION: Soft drop shadow & subtle caustic bounce under the dock bar
    float shadowDarkAccum = 0.0;
    vec3 causticAccum = vec3(0.0);

    if (uElevation > 0.005) {
      float shadowOffsetY = mix(2.0, 14.0, uElevation) * s;
      float shadowSpread = mix(8.0, 36.0, uElevation) * s;
      float sdShadow = sdRoundedBox(pos - (dockCenter + vec2(0.0, shadowOffsetY)), dockHalf * 1.01, dockR);
      float ambientShadow = 1.0 - smoothstep(-2.0, shadowSpread, sdShadow);

      float sdTight = sdRoundedBox(pos - (dockCenter + vec2(0.0, shadowOffsetY * 0.38)), dockHalf, dockR);
      float contactShadow = 1.0 - smoothstep(-1.0, shadowSpread * 0.42, sdTight);

      float shadowDarkness = mix(0.52, 0.28, uLightMode) * uElevation;
      shadowDarkAccum = (ambientShadow * 0.60 + contactShadow * 0.40) * shadowDarkness;

      vec3 causticTint = sampleBg(dockToViewport(dockCenter + vec2(0.0, dockHalf.y * 0.45)));
      float causticMask = (1.0 - smoothstep(0.0, 24.0 * s, sdShadow)) * smoothstep(-2.0, 8.0 * s, dd);
      causticAccum = causticTint * causticMask * 0.14 * uElevation * uTransparency;
    }

    // 2) OUTER DOCK BAR: Transparent Liquid Glass with curved meniscus refraction & dispersion
    float dockMask = 1.0 - smoothstep(-1.2, 1.0, dd);
    float blurPx = uBlur * 15.5 * s;
    vec3 glassColAccum = vec3(0.0);

    if (dockMask > 0.001) {
      float barEdgeBand = mix(16.0, 34.0, clamp(uRefraction, 0.0, 1.2)) * s;
      float bt = clamp(-dd / max(1.0, barEdgeBand), 0.0, 1.0);
      float barMeniscus = pow(1.0 - bt, 2.05);
      vec2 bn = getNormal(pos - dockCenter, dockHalf, dockR);

      float barMag = 1.0 + 0.048 * uElevation * uTransparency;
      vec2 magPos = dockCenter + (pos - dockCenter) / barMag;

      float refractStrength = 30.0 * uRefraction * barMeniscus * s;
      vec2 baseSampleVp = dockToViewport(magPos);
      float localBlur = max(0.85, blurPx * mix(0.42, 1.0, bt));

      vec3 rSample = sampleBgBlurred(baseSampleVp - bn * (refractStrength * 1.11), localBlur);
      vec3 gSample = sampleBgBlurred(baseSampleVp - bn * (refractStrength * 1.00), localBlur);
      vec3 bSample = sampleBgBlurred(baseSampleVp - bn * (refractStrength * 0.89), localBlur);
      vec3 refractedBar = saturateColor(vec3(rSample.r, gSample.g, bSample.b), 1.28);

      vec3 darkTint = vec3(0.105, 0.115, 0.145);
      vec3 lightTint = vec3(0.96, 0.97, 1.0);
      vec3 barTint = mix(darkTint, lightTint, uLightMode);
      float tintAlpha = mix(0.70, 0.11, uTransparency);
      vec3 glassBar = mix(refractedBar, barTint, tintAlpha);

      // Convex vertical depth shading
      float normY = clamp((pos.y - (dockCenter.y - dockHalf.y)) / max(1.0, dockHalf.y * 2.0), 0.0, 1.0);
      glassBar += mix(vec3(0.065), vec3(0.10), uLightMode) * (1.0 - normY) * 0.62;

      // Specular Fresnel rim
      float barFresnel = pow(1.0 - bt, 7.2);
      float topLight = pow(max(0.0, -bn.y), 2.1);
      float botLight = pow(max(0.0,  bn.y), 2.8);
      vec3 rimWhite = mix(vec3(0.90, 0.95, 1.0), vec3(1.0, 1.0, 1.0), uLightMode);
      glassBar += rimWhite * barFresnel * (0.20 + 0.34 * topLight + 0.18 * botLight);

      // Crisp outer hairline bevel
      float barStroke = smoothstep(-2.0, -0.35, dd) * (1.0 - smoothstep(-0.35, 0.9, dd));
      glassBar += mix(vec3(0.50, 0.56, 0.68), vec3(0.95, 0.97, 1.0), uLightMode) * barStroke * (0.56 + 0.44 * topLight);

      // Subtle inner crystal groove
      float innerGroove = smoothstep(-3.3, -1.9, dd) * (1.0 - smoothstep(-1.9, -1.1, dd));
      glassBar *= (1.0 - innerGroove * mix(0.14, 0.06, uLightMode));

      glassColAccum = clamp(glassBar, 0.0, 1.0);
    }

    // 3) UNIFIED SINGLE MORPHING LIQUID GLASS PILL / LENS (zero duplicate layer!)
    float pillMask = 0.0;
    vec3 pillCol = vec3(0.0);

    if (uShowRest > 0.01) {
      // Single geometry centered at uLensCenter — never splits into two pills
      vec2 pillHalf = uLensSize * 0.5;
      float pillR = pillHalf.y;
      vec2 p = pos - uLensCenter;
      float ld = sdRoundedBox(p, pillHalf, pillR);

      // Shadow cast beneath the lifted lens onto the dock bar & page
      if (active > 0.005) {
        float lensShadowSpread = mix(12.0, 24.0, uElevation) * s;
        float lensShadow = (1.0 - smoothstep(-2.0, lensShadowSpread, ld)) * active;
        float lensShadowFactor = lensShadow * mix(0.36, 0.18, uLightMode);
        shadowDarkAccum = 1.0 - (1.0 - shadowDarkAccum) * (1.0 - lensShadowFactor);
        glassColAccum *= (1.0 - lensShadowFactor);
      }

      if (ld < 1.5) {
        pillMask = (1.0 - smoothstep(-1.1, 0.8, ld)) * uShowRest;

        // Resting state: sleek crystal capsule with subtle curved edge refraction
        vec3 restTint = mix(vec3(0.035, 0.038, 0.055), vec3(1.0, 1.0, 1.0), uLightMode);
        float restAlpha = mix(0.46, 0.62, uLightMode);
        vec3 restCol = mix(glassColAccum, restTint, restAlpha);

        // Gentle meniscus edge highlight even while resting
        float restEdgeBand = 18.0 * s;
        float rt = clamp(-ld / max(1.0, restEdgeBand), 0.0, 1.0);
        vec2 rn = getNormal(p, pillHalf, pillR);
        float rTop = pow(max(0.0, -rn.y), 2.2);
        float rFresnel = pow(1.0 - rt, 5.5);
        restCol += mix(vec3(0.85, 0.90, 1.0), vec3(1.0, 1.0, 1.0), uLightMode) * rFresnel * (0.08 + 0.16 * rTop);

        float rRim = smoothstep(-1.6, -0.3, ld) * (1.0 - smoothstep(-0.3, 0.8, ld));
        restCol += mix(vec3(0.28, 0.30, 0.36), vec3(0.65), uLightMode) * rRim * 0.72;

        // Lifted state: high-curvature optical lens with 5-tap spectral dispersion
        vec3 lensCol = restCol;
        if (active > 0.005) {
          float edgeBand = 30.0 * s;
          float t = clamp(-ld / max(1.0, edgeBand), 0.0, 1.0);
          float meniscus = pow(1.0 - t, 1.95);

          float mag = mix(1.0, 1.13, active);
          vec2 basePos = uLensCenter + p / mag;

          float velBoost = min(8.0, abs(uVelocity) * 0.014);
          float refractAmt = (19.5 + velBoost) * max(0.35, uRefraction) * meniscus * s;

          float d0 = refractAmt * 1.10;
          float d1 = refractAmt * 1.05;
          float d2 = refractAmt * 1.00;
          float d3 = refractAmt * 0.95;
          float d4 = refractAmt * 0.90;

          float lensBlur = max(0.80, blurPx * 0.72);
          vec3 s0 = sampleSceneInsideLens(basePos - rn * d0, dockCenter, dockHalf, dockR, lensBlur);
          vec3 s1 = sampleSceneInsideLens(basePos - rn * d1, dockCenter, dockHalf, dockR, lensBlur);
          vec3 s2 = sampleSceneInsideLens(basePos - rn * d2, dockCenter, dockHalf, dockR, lensBlur);
          vec3 s3 = sampleSceneInsideLens(basePos - rn * d3, dockCenter, dockHalf, dockR, lensBlur);
          vec3 s4 = sampleSceneInsideLens(basePos - rn * d4, dockCenter, dockHalf, dockR, lensBlur);

          lensCol = vec3(
            s0.r * 0.60 + s1.r * 0.40,
            s1.g * 0.24 + s2.g * 0.52 + s3.g * 0.24,
            s3.b * 0.40 + s4.b * 0.60
          );

          // Glossy curved Liquid Glass specular + subtle iridescent rim
          float fresnel = pow(1.0 - t, 9.5);
          float topBot = smoothstep(0.16, 0.94, abs(rn.y));
          float gradT = clamp(p.x / max(1.0, pillHalf.x) * 0.5 + 0.5, 0.0, 1.0);
          vec3 rimWarm = mix(vec3(1.0, 0.36, 0.28), vec3(1.0, 0.84, 0.22), gradT);
          vec3 rimTint = mix(vec3(0.94, 0.97, 1.0), rimWarm, 0.24);
          lensCol += rimTint * fresnel * (0.24 + 0.28 * topBot);

          float topGlow = pow(max(0.0, -rn.y), 4.8) * pow(1.0 - t, 4.2);
          lensCol += vec3(1.0, 0.98, 0.95) * topGlow * 0.24;

          float edgeStroke = smoothstep(-1.3, -0.2, ld) * (1.0 - smoothstep(-0.2, 0.5, ld));
          lensCol += mix(vec3(0.58), rimWarm * 0.62, 0.28) * edgeStroke;
        }

        // Smooth morph between nestled crystal capsule & lifted magnifying lens
        float morphT = smoothstep(0.0, 0.9, active);
        pillCol = clamp(mix(restCol, lensCol, morphT), 0.0, 1.0);
      }
    }

    // Premultiplied alpha compositing over live DOM backdrop
    float pillClipMask = mix(dockMask, 1.0, smoothstep(0.0, 0.25, active));
    float effectivePillMask = pillMask * pillClipMask;
    float glassCoverage = clamp(max(dockMask, effectivePillMask), 0.0, 1.0);
    vec3 mergedGlass = mix(glassColAccum, pillCol, effectivePillMask);

    float shadowAlpha = clamp(shadowDarkAccum, 0.0, 0.92);
    float causticLuma = dot(causticAccum, vec3(0.333));
    float outsideAlpha = clamp(max(shadowAlpha, causticLuma * 0.45), 0.0, 0.92);
    vec3 outsidePremulRgb = clamp(min(causticAccum, vec3(outsideAlpha)), 0.0, 1.0);

    float outAlpha = mix(outsideAlpha, 1.0, glassCoverage);
    vec3 outPremulRgb = mix(outsidePremulRgb, mergedGlass, glassCoverage);

    gl_FragColor = vec4(outPremulRgb, outAlpha);
  }
`;

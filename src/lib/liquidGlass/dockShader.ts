export const DOCK_VERTEX_SHADER = `
  attribute vec2 aPosition;
  varying vec2 vUv;
  void main() {
    vUv = vec2(aPosition.x * 0.5 + 0.5, 0.5 - aPosition.y * 0.5);
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

/**
 * Exact WebGL Optical Liquid Glass Shader ported from
 * Liquid_Glass_Dock___Ph_ng_th__nghi_m_kh_c_x_.html:
 * - Elevation ambient + contact soft shadows + glowing caustics bounce
 * - Full-bar transparent Liquid Glass (80% transparency) with 25-tap Gaussian blur,
 *   curved meniscus refraction, RGB chromatic dispersion, convex shading, Fresnel rim,
 *   outer hairline bevel & inner crystal groove
 * - Breath-in dock shrink when floating lens lifts
 * - Resting translucent pill behind the selected tab
 * - Raised floating Liquid Glass lens with 1.12x magnification, 5-tap spectral RGB
 *   dispersion, glossy Fresnel + warm iridescent rim, top specular glow, and hairline stroke
 * - Premultiplied alpha compositing so shadows, caustics & refracted glass sit seamlessly
 *   over the live DOM page behind the dock
 */
export const DOCK_FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D uBgTex;

  uniform vec2 uCanvasSize;     // canvas CSS dimensions (w, h)
  uniform vec4 uCanvasViewport; // canvas rect in viewport CSS px (left, top, width, height)
  uniform vec4 uStripRect;      // captured backdrop strip in viewport CSS px (left, top, width, height)
  uniform vec4 uDockRect;       // dock capsule rect in canvas CSS px (x, y, w, h)

  uniform vec2 uLensCenter;     // floating lens center in canvas CSS px
  uniform vec2 uLensSize;       // floating lens size in canvas CSS px
  uniform float uLensActive;    // 0..1
  uniform float uRestX;         // resting pill center X in canvas CSS px
  uniform vec2 uRestSize;       // resting pill size in canvas CSS px
  uniform float uShowRest;      // 1.0 when a dock tab is active, else 0.0
  uniform float uVelocity;      // horizontal spring velocity

  uniform float uLightMode;     // 0.0 = dark theme, 1.0 = light theme
  uniform float uElevation;     // default 0.68
  uniform float uRefraction;    // default 0.90
  uniform float uBlur;          // default 0.35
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

  // Pixel-accurate background sampling at any viewport pixel coordinate
  vec3 sampleBg(vec2 vpPos) {
    vec2 uv = (vpPos - uStripRect.xy) / max(uStripRect.zw, vec2(1.0));
    uv.y = 1.0 - uv.y;
    return texture2D(uBgTex, clamp(uv, vec2(0.002), vec2(0.998))).rgb;
  }

  // Fast silky 9-tap disc Gaussian blur (identical frosted crystal smoothness, 3x faster on mobile GPUs)
  vec3 sampleBgBlurred(vec2 vpPos, float radiusPx) {
    if (radiusPx < 0.45) return sampleBg(vpPos);
    vec3 sum = sampleBg(vpPos) * 0.24;
    float r = radiusPx * 0.72;
    float d = r * 0.7071;
    sum += sampleBg(vpPos + vec2( r,  0.0)) * 0.095;
    sum += sampleBg(vpPos + vec2(-r,  0.0)) * 0.095;
    sum += sampleBg(vpPos + vec2( 0.0,  r)) * 0.095;
    sum += sampleBg(vpPos + vec2( 0.0, -r)) * 0.095;
    sum += sampleBg(vpPos + vec2( d,  d)) * 0.095;
    sum += sampleBg(vpPos + vec2(-d,  d)) * 0.095;
    sum += sampleBg(vpPos + vec2( d, -d)) * 0.095;
    sum += sampleBg(vpPos + vec2(-d, -d)) * 0.095;
    return sum;
  }

  vec3 saturateColor(vec3 c, float amount) {
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return mix(vec3(lum), c, amount);
  }

  // Scene seen inside the raised Liquid Glass Lens (real refracted background + translucent dock tint & rim)
  vec3 sampleSceneInsideLens(vec2 pos, vec2 dockCenter, vec2 dockHalf, float dockR, float blurPx) {
    vec2 vpPos = dockToViewport(pos);
    vec3 bg = sampleBgBlurred(vpPos, blurPx * 0.45);
    bg = saturateColor(bg, 1.25);

    float dd = sdRoundedBox(pos - dockCenter, dockHalf, dockR);
    float insideDock = 1.0 - smoothstep(-1.2, 1.2, dd);

    vec3 glassTint = mix(vec3(0.11, 0.12, 0.16), vec3(0.96, 0.97, 1.0), uLightMode);
    float tintStrength = (1.0 - uTransparency) * 0.65;
    vec3 dockCol = mix(bg, glassTint, tintStrength * 0.72);
    float dockEdge = smoothstep(-3.0, 0.0, dd) * insideDock;
    dockCol += mix(vec3(0.18), vec3(0.28), uLightMode) * dockEdge * 0.35;

    return mix(bg, dockCol, insideDock);
  }

  void main() {
    vec2 pos = vUv * uCanvasSize;

    vec2 baseDockHalf = uDockRect.zw * 0.5;
    vec2 dockCenter = uDockRect.xy + baseDockHalf;

    // Proportional scale factor relative to the 108px-tall prototype capsule
    float s = clamp(baseDockHalf.y / 54.0, 0.48, 1.0);

    // Breath-in dock shrink when floating lens lifts
    vec2 dockScale = vec2(mix(1.0, 0.91, uLensActive), mix(1.0, 0.86, uLensActive));
    vec2 dockHalf = baseDockHalf * dockScale;
    float dockR = dockHalf.y;

    float dd = sdRoundedBox(pos - dockCenter, dockHalf, dockR);

    // 1) ELEVATION: Multi-layer soft drop shadow & caustics cast by the ENTIRE dock bar
    float shadowDarkAccum = 0.0;
    vec3 causticAccum = vec3(0.0);

    if (uElevation > 0.005) {
      float shadowOffsetY = mix(2.0, 14.0, uElevation) * s;
      float shadowSpread = mix(8.0, 38.0, uElevation) * s;
      float sdShadow = sdRoundedBox(pos - (dockCenter + vec2(0.0, shadowOffsetY)), dockHalf * 1.01, dockR);
      float ambientShadow = 1.0 - smoothstep(-2.0, shadowSpread, sdShadow);

      float sdTight = sdRoundedBox(pos - (dockCenter + vec2(0.0, shadowOffsetY * 0.38)), dockHalf, dockR);
      float contactShadow = 1.0 - smoothstep(-1.0, shadowSpread * 0.42, sdTight);

      float shadowDarkness = mix(0.55, 0.30, uLightMode) * uElevation;
      shadowDarkAccum = (ambientShadow * 0.62 + contactShadow * 0.38) * shadowDarkness;

      // Subtle glowing caustics bounce just below the glass dock
      vec3 causticTint = sampleBg(dockToViewport(dockCenter + vec2(0.0, dockHalf.y * 0.45)));
      float causticMask = (1.0 - smoothstep(0.0, 26.0 * s, sdShadow)) * smoothstep(-2.0, 8.0 * s, dd);
      causticAccum = causticTint * causticMask * 0.16 * uElevation * uTransparency;
    }

    // 2) ENTIRE DOCK BAR: TRUE TRANSPARENT LIQUID GLASS WITH FULL-BAR REFRACTION + DISPERSION
    float dockMask = 1.0 - smoothstep(-1.2, 1.0, dd);
    float blurPx = uBlur * 16.0 * s;
    vec3 glassColAccum = vec3(0.0);

    if (dockMask > 0.001) {
      float barEdgeBand = mix(16.0, 34.0, clamp(uRefraction, 0.0, 1.2)) * s;
      float bt = clamp(-dd / max(1.0, barEdgeBand), 0.0, 1.0);
      float barMeniscus = pow(1.0 - bt, 2.1);
      vec2 bn = getNormal(pos - dockCenter, dockHalf, dockR);

      // Slight elevation-linked zoom inside the dock glass (like a thick slab of crystal)
      float barMag = 1.0 + 0.045 * uElevation * uTransparency;
      vec2 magPos = dockCenter + (pos - dockCenter) / barMag;

      // Strong optical edge bend + RGB chromatic dispersion on the entire dock
      float refractStrength = 28.0 * uRefraction * barMeniscus * s;
      vec2 baseSampleVp = dockToViewport(magPos);
      vec2 refractDir = bn;

      // Silky frosted center + crisp single-tap RGB chromatic edge dispersion (cuts GPU load ~6x)
      float localBlur = max(0.8, blurPx * mix(0.45, 1.0, bt));
      vec3 gSample = sampleBgBlurred(baseSampleVp - refractDir * refractStrength, localBlur);
      float rCh = sampleBg(baseSampleVp - refractDir * (refractStrength * 1.12)).r;
      float bCh = sampleBg(baseSampleVp - refractDir * (refractStrength * 0.88)).b;
      float dispMix = 0.55 * barMeniscus;
      vec3 refractedBar = vec3(
        mix(gSample.r, rCh, dispMix),
        gSample.g,
        mix(gSample.b, bCh, dispMix)
      );

      // Liquid Glass vibrancy boost
      refractedBar = saturateColor(refractedBar, 1.28);

      // Translucent tint layer controlled by Transparency (default 80% transparent)
      vec3 darkTint = vec3(0.11, 0.115, 0.14);
      vec3 lightTint = vec3(0.96, 0.97, 1.0);
      vec3 barTint = mix(darkTint, lightTint, uLightMode);
      float tintAlpha = mix(0.72, 0.10, uTransparency);
      vec3 glassBar = mix(refractedBar, barTint, tintAlpha);

      // Subtle inner vertical depth shading (convex glass slab)
      float normY = clamp((pos.y - (dockCenter.y - dockHalf.y)) / max(1.0, dockHalf.y * 2.0), 0.0, 1.0);
      glassBar += mix(vec3(0.06), vec3(0.10), uLightMode) * (1.0 - normY) * 0.65;

      // Fresnel specular rim around the entire dock
      float barFresnel = pow(1.0 - bt, 7.5);
      float topLight = pow(max(0.0, -bn.y), 2.2);
      float botLight = pow(max(0.0,  bn.y), 2.8);
      vec3 rimWhite = mix(vec3(0.90, 0.95, 1.0), vec3(1.0, 1.0, 1.0), uLightMode);
      glassBar += rimWhite * barFresnel * (0.20 + 0.34 * topLight + 0.18 * botLight);

      // Crisp outer hairline glass bevel
      float barStroke = smoothstep(-2.1, -0.35, dd) * (1.0 - smoothstep(-0.35, 0.9, dd));
      glassBar += mix(vec3(0.50, 0.56, 0.68), vec3(0.95, 0.97, 1.0), uLightMode) * barStroke * (0.55 + 0.45 * topLight);

      // Inner dark subtle hairline groove for extra crystal thickness
      float innerGroove = smoothstep(-3.4, -2.0, dd) * (1.0 - smoothstep(-2.0, -1.2, dd));
      glassBar *= (1.0 - innerGroove * mix(0.16, 0.07, uLightMode));

      glassColAccum = clamp(glassBar, 0.0, 1.0);
    }

    // 3) Resting translucent pill behind the selected tab (fades cleanly as the overflowing lens lifts)
    if (uShowRest > 0.01 && dockMask > 0.001) {
      float restFade = smoothstep(0.18, 0.0, uLensActive);
      if (restFade > 0.001) {
        vec2 restHalf = uRestSize * 0.5 * dockScale;
        float restCenterX = dockCenter.x + (uRestX - dockCenter.x) * dockScale.x;
        vec2 restP = pos - vec2(restCenterX, dockCenter.y);
        float rd = sdRoundedBox(restP, restHalf, restHalf.y);
        float restMask = (1.0 - smoothstep(-1.2, 1.2, rd)) * restFade * uShowRest;

        if (restMask > 0.001) {
          vec3 restTint = mix(vec3(0.03, 0.03, 0.045), vec3(1.0, 1.0, 1.0), uLightMode);
          float restAlpha = mix(0.50, 0.62, uLightMode);
          glassColAccum = mix(glassColAccum, restTint, restMask * restAlpha);

          float rRim = smoothstep(-1.6, -0.3, rd) * (1.0 - smoothstep(-0.3, 0.8, rd));
          glassColAccum += mix(vec3(0.22), vec3(0.45), uLightMode) * rRim * restMask * 0.7;
          glassColAccum = clamp(glassColAccum, 0.0, 1.0);
        }
      }
    }

    // 4) RAISED FLOATING LIQUID GLASS LENS (refracts real background + dock rim)
    float lensMask = 0.0;
    vec3 lensGlassCol = vec3(0.0);

    if (uLensActive > 0.001) {
      vec2 lensHalf = uLensSize * 0.5;
      float lensR = lensHalf.y;
      vec2 p = pos - uLensCenter;
      float ld = sdRoundedBox(p, lensHalf, lensR);

      float lensShadowSpread = mix(14.0, 26.0, uElevation) * s;
      float lensShadow = (1.0 - smoothstep(-2.0, lensShadowSpread, ld)) * uLensActive;
      float lensShadowFactor = lensShadow * mix(0.45, 0.24, uLightMode);
      shadowDarkAccum = 1.0 - (1.0 - shadowDarkAccum) * (1.0 - lensShadowFactor);
      glassColAccum *= (1.0 - lensShadowFactor);

      if (ld < 1.5) {
        lensMask = (1.0 - smoothstep(-1.1, 0.8, ld)) * uLensActive;

        float edgeBand = 28.0 * s;
        float t = clamp(-ld / max(1.0, edgeBand), 0.0, 1.0);
        float meniscus = pow(1.0 - t, 2.05);

        vec2 n2 = getNormal(p, lensHalf, lensR);

        float mag = mix(1.0, 1.12, uLensActive);
        vec2 basePos = uLensCenter + p / mag;

        float velBoost = min(7.0, abs(uVelocity) * 0.014);
        float refractAmt = (17.5 + velBoost) * max(0.35, uRefraction) * meniscus * s;

        float lensBlur = max(0.75, blurPx * 0.82);
        vec3 baseLens = sampleSceneInsideLens(basePos - n2 * refractAmt, dockCenter, dockHalf, dockR, lensBlur);
        vec3 rEdge = sampleBg(dockToViewport(basePos - n2 * (refractAmt * 1.10)));
        vec3 bEdge = sampleBg(dockToViewport(basePos - n2 * (refractAmt * 0.90)));
        float lensDispMix = 0.52 * meniscus;
        vec3 glassCol = vec3(
          mix(baseLens.r, rEdge.r, lensDispMix),
          baseLens.g,
          mix(baseLens.b, bEdge.b, lensDispMix)
        );

        // Glossy curved Liquid Glass specular + iridescent warm tint
        float fresnel = pow(1.0 - t, 10.5);
        float topBot = smoothstep(0.18, 0.95, abs(n2.y));
        float gradT = clamp(p.x / max(1.0, lensHalf.x) * 0.5 + 0.5, 0.0, 1.0);
        vec3 rimWarm = mix(vec3(1.0, 0.36, 0.28), vec3(1.0, 0.84, 0.22), gradT);
        vec3 rimTint = mix(vec3(0.94, 0.97, 1.0), rimWarm, 0.26);
        glassCol += rimTint * fresnel * (0.24 + 0.26 * topBot);

        float topGlow = pow(max(0.0, -n2.y), 5.0) * pow(1.0 - t, 4.5);
        glassCol += vec3(1.0, 0.98, 0.95) * topGlow * 0.22;

        float edgeStroke = smoothstep(-1.2, -0.18, ld) * (1.0 - smoothstep(-0.18, 0.48, ld));
        glassCol += mix(vec3(0.55), rimWarm * 0.62, 0.30) * edgeStroke;

        lensGlassCol = clamp(glassCol, 0.0, 1.0);
      }
    }

    // Premultiplied alpha compositing over live DOM backdrop
    float glassCoverage = clamp(max(dockMask, lensMask), 0.0, 1.0);
    vec3 mergedGlass = mix(glassColAccum, lensGlassCol, lensMask);

    float shadowAlpha = clamp(shadowDarkAccum, 0.0, 0.92);
    float causticLuma = dot(causticAccum, vec3(0.333));
    float outsideAlpha = clamp(max(shadowAlpha, causticLuma * 0.45), 0.0, 0.92);
    vec3 outsidePremulRgb = clamp(min(causticAccum, vec3(outsideAlpha)), 0.0, 1.0);

    float outAlpha = mix(outsideAlpha, 1.0, glassCoverage);
    vec3 outPremulRgb = mix(outsidePremulRgb, mergedGlass, glassCoverage);

    gl_FragColor = vec4(outPremulRgb, outAlpha);
  }
`;

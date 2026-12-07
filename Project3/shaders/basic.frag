#version 300 es
// basic.frag — STUDENT FILE. Decides the color of each pixel.
// Right now: the texture color only, with no lighting at all.
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;   // interpolated normals are no longer unit length: normalize() before use
in vec3 vWorldPosition;

uniform sampler2D uTexture;
uniform bool uHasTexture;     // false if the model has no texture coordinates
uniform vec3 uFallbackColor;  // used when uHasTexture is false
uniform float uTime;          // seconds, wraps around every 1000 s (see main.js)

out vec4 fragColor;

//Added for camera position
uniform vec3 uCameraPosition;

//Added for ambient light
uniform vec3 uAmbientColor;
uniform float uAmbientIntensity;

//Added for directional light
uniform vec3 uDirectionalVector;
uniform vec3 uDirectionalColor;
uniform float uDirectionalIntensity;

//Added for point light
uniform vec3 uPointPosition;
uniform vec3 uPointColor;
uniform float uPointIntensity;

//Added material properties
uniform vec3 uMaterialColor;
uniform vec3 uSpecularColor;
uniform float uShininess;

void main() {
  //base color for the pixel comes from the texture, if a texture is present
  //  else a fallback color
  vec3 baseColor = uHasTexture ? texture(uTexture, vTexCoord).rgb : uFallbackColor;

  // TODO (lighting, texturing, material)
  //References https://learnopengl.com/Advanced-Lighting/Advanced-Lighting
  //and https://learnopengl.com/lighting/light-casters

  baseColor *= uMaterialColor;

  vec3 normal = normalize(vWorldNormal);
  vec3 viewDir = normalize(uCameraPosition - vWorldPosition);
  vec3 lighting = uAmbientColor * uAmbientIntensity;
  vec3 lightDir = normalize(-uDirectionalVector);

  float diffuse = max(dot(normal, lightDir), 0.0);

  vec3 halfwayDir = normalize(lightDir + viewDir);

  float spec = pow(max(dot(normal, halfwayDir), 0.0),uShininess);

  lighting += uDirectionalColor * uDirectionalIntensity * (diffuse * baseColor + spec * uSpecularColor);
  
  vec3 pointDifference = uPointPosition - vWorldPosition;
  float distanceToLight = length(pointDifference);
  vec3 pointDirection = normalize(pointDifference);
  float pointDiffuse = max(dot(normal, pointDirection), 0.0);
  vec3 pointHalfway = normalize(pointDirection + viewDir);
  float pointSpecular = pow(max(dot(normal, pointHalfway), 0.0),uShininess);
  float attenuation = 1.0 / (1.0 + 0.09 * distanceToLight + 0.032 * distanceToLight * distanceToLight);

  lighting += uPointColor * uPointIntensity * attenuation *(pointDiffuse * baseColor + pointSpecular * uSpecularColor);
  
  vec3 finalColor = baseColor * lighting;

  fragColor = vec4(finalColor, 1.0);
}

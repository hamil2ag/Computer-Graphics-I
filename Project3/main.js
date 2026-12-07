// main.js — STUDENT FILE. Loads a model and its texture, then draws it every frame.
//
// Read this file top to bottom: main() runs the startup steps in order,
// loadModel() shows how we wait for files, and render() draws one frame.

import { parseOBJ } from './obj-loader.js';
import {
  loadText, loadImage, showError, getWebGL2Context, resizeCanvasToDisplaySize,
  createProgram, getUniforms, createAttributeBuffer, createIndexBuffer, createTexture,
  OrbitCamera,
} from './helpers.js';

const { mat3, mat4 } = glMatrix;

let level = 1;

// -----------------------------------------------------------------------------
// Settings
// -----------------------------------------------------------------------------
//The default values are what is shown in level 1
let settings = {
  ambientColor: [1, 0.4, 0.4],
  ambientIntensity: 0.4,

  directionalVector: [-0.5, 0.8, 0.6],
  directionalColor: [1.0, 0.2, 0.2],
  directionalIntensity: 0.7,

  pointPosition: [2.0, 1.4, 1.6],
  pointColor: [0.8, 1.0, 0.8],
  pointIntensity: 1.0,

  materialColor: [0.75, 0.75, 1.0],
  specularColor: [1.0, 1.0, 1.0],
  shininess: 5,
};

// Level 3 and 4 audio data
let redData = [];
let greenData = [];
let blueData = [];
let audioDuration = 0;
let audioStartTime = 0;
let rgbBrightness = [1, 1, 1];

//Level 3 and 4
//Loading in the data from the .json files
async function loadAudioData() {
  const [red, green, blue] = await Promise.all([
    loadText('level3and4/red.json'),
    loadText('level3and4/green.json'),
    loadText('level3and4/blue.json')
  ]);
  redData = JSON.parse(red);
  greenData = JSON.parse(green);
  blueData = JSON.parse(blue);

  //Safeguard even though all three files should be the same size
  audioDuration = Math.min(
    redData[redData.length - 1].time,
    greenData[greenData.length - 1].time,
    blueData[blueData.length - 1].time
  );

  //Maps the html range slider to the full audio duration
  document.getElementById('audioTimeHtml').max = audioDuration;
}

//Level 3 and 4
//Converts the logarithmic dB values to a linear scale
//Also bounds from 0.3-1 for smoother effect
function dBMapper(dB) {
  return Math.max(0.3, Math.min(1, (Math.pow(10, dB / 20) * 7) + 0.3));
}

//Level 3 and 4
//Returns the volume_db value of the first timestamp greater than or equal to the current time
function volumeAtTime(data, time) {
  for (let i = 0; i < data.length; i++) {
    if (data[i].time >= time) {
      return data[i].volume_db;
    }
  }
}

//Level 3 and 4
//Updates the RGB brightness based on the json data corresponding to the current time
function updateBrightness(time) {
  const redVolume = volumeAtTime(redData, time);
  const greenVolume = volumeAtTime(greenData, time);
  const blueVolume = volumeAtTime(blueData, time);

  rgbBrightness = [
    dBMapper(redVolume),
    dBMapper(greenVolume),
    dBMapper(blueVolume)
  ];
}

//Level 4
//Calculates the elapsed time since level 4
function updateLevel4(timeMs) {
  const elapsedTime = (timeMs - audioStartTime) / 1000;

  const time = elapsedTime % audioDuration;

  updateBrightness(time);
}

// Each entry in the model dropdown (index.html) must have a matching key here.
const MODELS = {
  spot:   { obj: 'models/spot.obj',   texture: 'models/spot_texture.png' },
  teapot: { obj: 'models/teapot.obj', texture: 'models/texture.png' } //Switched the texture to this cool pattern I made
};

// Must match the layout(location = N) numbers in shaders/basic.vert.
const ATTRIB = { position: 0, normal: 1, texCoord: 2 };

//const BACKGROUND_COLOR = [0.15, 0.15, 0.17, 1.0];
const BACKGROUND_COLOR = [0, 0, 0, 1.0];
const FALLBACK_COLOR = [1.0, 0.0, 1.0]; // magenta = "no texture coordinates"
const FIELD_OF_VIEW = (45 * Math.PI) / 180;

// A float has about 7 significant digits. If time grew forever, animations in
// the shader would get choppy after a few hours, so we wrap it around instead.
const TIME_WRAP_SECONDS = 1000;

// -----------------------------------------------------------------------------
// State shared between the functions below
// -----------------------------------------------------------------------------
let gl;              // the WebGL2 context
let program;         // the compiled shader program
let uniforms;        // uniform locations, by name
let camera;          // OrbitCamera from helpers.js
let currentModel = null; // what render() draws: { vao, indexCount, texture, hasUVs, buffers }
let latestLoadId = 0;    // see loadModel()

// -----------------------------------------------------------------------------
// Startup
// -----------------------------------------------------------------------------

// main() is async, so any error inside it becomes a rejected Promise.
// .catch(showError) puts that error on the page instead of failing silently.
main().catch(showError);

async function main() {
  const canvas = document.getElementById('canvas');
  gl = getWebGL2Context(canvas);
  gl.enable(gl.DEPTH_TEST);
  // Back-face culling stays OFF: the teapot has open edges (around the lid and
  // spout), and culling would make the inside of those openings disappear.

  // Step 1: load both shader files *at the same time*, then wait for both.
  // Promise.all resolves when every promise in the list has resolved.
  const [vertexSource, fragmentSource] = await Promise.all([
    loadText('shaders/basic.vert'),
    loadText('shaders/basic.frag'),
  ]);
  program = createProgram(gl, vertexSource, fragmentSource);
  uniforms = getUniforms(gl, program, [
    'uModel', 'uView', 'uProjection', 'uNormalMatrix',
    'uTexture', 'uHasTexture', 'uFallbackColor', 'uTime',
    // TODO (lighting): add the names of your light and material uniforms here.
    'uCameraPosition', 'uAmbientColor', 'uAmbientIntensity', 'uDirectionalVector', 'uDirectionalColor', 'uDirectionalIntensity',
    'uPointPosition', 'uPointColor', 'uPointIntensity', 'uMaterialColor', 'uSpecularColor', 'uShininess'
  ]);

  camera = new OrbitCamera(canvas);

  // Step 2: load the first model. `await` pauses main() here until the OBJ
  // file AND its texture image have both arrived, so render() never runs
  // with a missing texture (the classic "black model" bug).
  const modelSelect = document.getElementById('model-select');
  await loadModel(modelSelect.value);

  // Step 3: hook up the page controls.
  modelSelect.addEventListener('change', () => {
    loadModel(modelSelect.value).catch(showError);
  });
  document.getElementById('reset-view').addEventListener('click', () => camera.reset());

  // TODO (UI controls): connect your light controls in index.html here.
  await loadAudioData();
  setupLightControls();
  setupLevelControls();

  // Step 4: everything is ready, so start drawing.
  requestAnimationFrame(render);
}

// -----------------------------------------------------------------------------
// Loading a model
// -----------------------------------------------------------------------------

async function loadModel(name) {
  const files = MODELS[name];
  if (!files) throw new Error(`No model named "${name}" in MODELS (main.js).`);

  // If the user picks another model before this one finishes loading, the
  // newer request should win. Each call takes a ticket number; when the files
  // arrive we check that our ticket is still the latest.
  const loadId = ++latestLoadId;
  setStatus(`Loading ${name}…`);

  // Start both downloads at once and wait for both to finish.
  const [objText, image] = await Promise.all([
    loadText(files.obj),
    loadImage(files.texture),
  ]);
  if (loadId !== latestLoadId) return; // a newer loadModel() call took over

  const mesh = parseOBJ(objText);
  const newModel = uploadModel(mesh, image);

  // Swap in the new model only now that it is complete. Until this line,
  // render() keeps drawing the previous one.
  if (currentModel) deleteModel(currentModel);
  currentModel = newModel;
  camera.reset();

  const triangles = mesh.indices.length / 3;
  const vertices = mesh.positions.length / 3;
  setStatus(`${name}: ${triangles.toLocaleString()} triangles, ${vertices.toLocaleString()} vertices`);
}

/** Copy mesh data and the texture image into GPU memory. */
function uploadModel(mesh, image) {
  // A vertex array object (VAO) records which buffers feed which attributes,
  // so drawing later only needs gl.bindVertexArray(vao).
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [
    createAttributeBuffer(gl, ATTRIB.position, mesh.positions, 3),
    createAttributeBuffer(gl, ATTRIB.normal, mesh.normals, 3),
    createAttributeBuffer(gl, ATTRIB.texCoord, mesh.uvs, 2),
    createIndexBuffer(gl, mesh.indices),
  ];
  gl.bindVertexArray(null);

  return {
    vao,
    buffers,
    indexCount: mesh.indices.length,
    texture: createTexture(gl, image),
    hasUVs: mesh.hasUVs,
  };
}

/** Free the GPU memory of a model we no longer draw. */
function deleteModel(model) {
  gl.deleteVertexArray(model.vao);
  model.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
  gl.deleteTexture(model.texture);
}

function setStatus(text) {
  document.getElementById('status').textContent = text;
}

//Level 2
//Maps the html UI with its js counterpart
function setupLightControls() {
  bindColor('ambientColorHtml', 'ambientColor');
  bindRange('ambientIntensityHtml', 'ambientIntensity');

  bindColor('directionalColorHtml', 'directionalColor');
  bindRange('directionalXHtml', 'directionalVector', 0);
  bindRange('directionalYHtml', 'directionalVector', 1);
  bindRange('directionalZHtml', 'directionalVector', 2);
  bindRange('directionalIntensityHtml', 'directionalIntensity');

  bindColor('pointColorHtml', 'pointColor');
  bindRange('pointXHtml', 'pointPosition', 0);
  bindRange('pointYHtml', 'pointPosition', 1);
  bindRange('pointZHtml', 'pointPosition', 2);
  bindRange('pointIntensityHtml', 'pointIntensity');
  
}

//Level 2
//Binds the value of the html range slider to its js counterpart and vice versa
function bindRange(id, setting, index = null) {
  const input = document.getElementById(id);

  //Default settings are applied
  //Checks whether the setting is an individual value or an element of an array
  if (index == null) {
    input.value = settings[setting];
  } else {
    input.value = settings[setting][index];
  }

  //Settings are changed based on html range slider
  input.addEventListener('input', () => {
    if (index == null) {
      settings[setting] = Number(input.value);
    } else {
      settings[setting][index] = Number(input.value);
    }
  });
}

//Level 2
//Binds the hex value of the html color picker to its js counterpart and vice versa
function bindColor(id, setting) {
  const input = document.getElementById(id);

  input.value = rgbToHex(settings[setting]);

  input.addEventListener('input', () => {
      settings[setting] = hexToRgb(input.value);
  });
}

//Level 2
//Takes inspiration from https://stackoverflow.com/questions/5623838/rgb-to-hex-and-hex-to-rgb
function rgbToHex(color) {
  //Scales the values to 0-255, then sets them from decimal to hex and joins them together
  return '#' + color.map(value => Math.round(value * 255).toString(16)).join('');
}
function hexToRgb(hex) {
  //Converts the hexadecimal color back into RGB values between 0 and 1
  var result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return [  parseInt(result[1], 16) / 255,
            parseInt(result[2], 16) / 255,
            parseInt(result[3], 16) / 255 ];
}

//Level 2
//Binds keys 1-4 with their respective levels
function setupLevelControls() {
  const controls1 = document.getElementById('level1-controls');
  const controls2 = document.getElementById('level2-controls');
  const controls3 = document.getElementById('level3-controls');
  const controls4 = document.getElementById('level4-controls');

  document.addEventListener('keydown', (event) => {
  event.preventDefault();
  switch (event.key) {
    case ("1"):
        level = 1;  }
  //Level 2
  switch (event.key) {
    case ("2"):
        level = 2;
  }
  //Level 3
  switch (event.key) {
    case ("3"):
        level = 3;
  }
  //Level 4
  switch (event.key) {
    case ("4"):
        level = 4;
        //Current timestamp is recorded for updateLevel4()
        audioStartTime = performance.now();
  }

  controls1.hidden = (level != 1);
  controls2.hidden = (level != 2);
  controls3.hidden = (level != 3);
  controls4.hidden = (level != 4);
  });

  const slider = document.getElementById('audioTimeHtml');
  const display = document.getElementById('audioTimeHtmlDisplay');

  slider.addEventListener('input', () => {
    const time = Number(slider.value);

    updateBrightness(time);

    display.textContent = `Time: ${time.toFixed(4)}s`;
  });

  updateBrightness(0);
}

// -----------------------------------------------------------------------------
// Drawing
// -----------------------------------------------------------------------------

// The browser calls render() once per screen refresh (usually 60 times a
// second) and passes the time in milliseconds since the page loaded.
function render(timeMs) {
  resizeCanvasToDisplaySize(gl.canvas);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.clearColor(...BACKGROUND_COLOR);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // --- Matrices ---
  // The loader already centered the model and scaled it to fit in [-1, 1],
  // so the model matrix starts as the identity.
  const model = mat4.create();
  const view = camera.getViewMatrix();
  const aspect = gl.canvas.width / gl.canvas.height;
  const projection = mat4.perspective(mat4.create(), FIELD_OF_VIEW, aspect, 0.05, 100);
  // Normals need the inverse transpose of the model matrix so they stay
  // perpendicular to the surface under non-uniform scaling.
  const normalMatrix = mat3.normalFromMat4(mat3.create(), model);

  gl.useProgram(program);
  gl.uniformMatrix4fv(uniforms.uModel, false, model);
  gl.uniformMatrix4fv(uniforms.uView, false, view);
  gl.uniformMatrix4fv(uniforms.uProjection, false, projection);
  gl.uniformMatrix3fv(uniforms.uNormalMatrix, false, normalMatrix);
  gl.uniform1f(uniforms.uTime, (timeMs / 1000) % TIME_WRAP_SECONDS);

  // --- Texture ---
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, currentModel.texture);
  gl.uniform1i(uniforms.uTexture, 0); // the sampler reads from texture unit 0
  gl.uniform1i(uniforms.uHasTexture, currentModel.hasUVs ? 1 : 0);
  gl.uniform3fv(uniforms.uFallbackColor, FALLBACK_COLOR);

  // TODO (lighting): send light and material values to the shaders here,
  // e.g. the camera position from camera.getPosition().
  const cameraPosition = camera.getPosition();
  gl.uniform3fv(uniforms.uCameraPosition, cameraPosition);
  //gl.uniform3fv(uniforms.uAmbientColor, settings.ambientColor);
  gl.uniform1f(uniforms.uAmbientIntensity, settings.ambientIntensity);
  gl.uniform3fv(uniforms.uDirectionalVector, settings.directionalVector);
  //gl.uniform3fv(uniforms.uDirectionalColor, settings.directionalColor);
  gl.uniform1f(uniforms.uDirectionalIntensity, settings.directionalIntensity);
  gl.uniform3fv(uniforms.uPointPosition, settings.pointPosition);
  //gl.uniform3fv(uniforms.uPointColor, settings.pointColor);
  gl.uniform1f(uniforms.uPointIntensity, settings.pointIntensity);
  gl.uniform3fv(uniforms.uMaterialColor, settings.materialColor);
  gl.uniform3fv(uniforms.uSpecularColor, settings.specularColor);
  gl.uniform1f(uniforms.uShininess, settings.shininess);

  // TODO (artistic): update any values that change over time here.
  let ambientColorLocal = settings.ambientColor;
  let directionalColorLocal = settings.directionalColor;
  let pointColorLocal = settings.pointColor;
  //Levels 3 and 4
  if (level == 3 || level == 4) {
    ambientColorLocal = settings.ambientColor.map((value, i) => value * rgbBrightness[i]);
    directionalColorLocal = settings.directionalColor.map((value, i) => value * rgbBrightness[i]);
    pointColorLocal = settings.pointColor.map((value, i) => value * rgbBrightness[i]);
  }
  gl.uniform3fv(uniforms.uAmbientColor, ambientColorLocal);
  gl.uniform3fv(uniforms.uDirectionalColor, directionalColorLocal);
  gl.uniform3fv(uniforms.uPointColor, pointColorLocal);
  if (level == 4) {
    updateLevel4(timeMs);
  }

  // --- Draw ---
  gl.bindVertexArray(currentModel.vao);
  gl.drawElements(gl.TRIANGLES, currentModel.indexCount, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);

  requestAnimationFrame(render);
}

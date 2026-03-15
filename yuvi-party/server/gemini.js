// Gemini Video Generation API integration (Veo 3.1) + rembg post-processing
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const VEO_MODEL = 'veo-3.1-generate-preview';

/**
 * Generate an avatar video.
 * Step 1: Use Gemini text model to analyze the image and craft a tailored animation prompt.
 * Step 2: Use Veo to generate the video with that prompt.
 * Step 3: Post-process with rembg if available.
 */
async function analyzeImageForPrompt(base64Image, mimeType, apiKey) {
  console.log('[Gemini] Analyzing image to craft animation prompt...');

  const response = await fetch(
    `${GEMINI_API_BASE}/models/gemini-2.0-flash:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Image,
            },
          },
          {
            text: `Look at this character image carefully. Identify the character, what it's wearing, what accessories or props it has (instruments, hats, objects, etc.), and its overall vibe.

Write a short, vivid animation prompt (2-3 sentences) describing how this character performs a VICTORY CELEBRATION — they just won a game and are ecstatic! The animation must naturally USE every prop and accessory visible — if it has a guitar, it should shred a victory riff; if it has a hat, it should toss it in the air; if it has a boombox, it should crank up the volume and dance, etc. Think fist pumps, jumping for joy, triumphant poses, confetti energy.

Rules:
- Output ONLY the animation prompt, nothing else
- Do not describe the character's appearance — focus purely on victory celebration movement and action
- Make it triumphant, exciting, and bursting with winner energy
- Keep the character centered in frame`
          }
        ]
      }]
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    console.warn(`[Gemini] Image analysis failed: ${err}`);
    return null;
  }

  const result = await response.json();
  const animationPrompt = result.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  console.log(`[Gemini] Generated animation prompt: ${animationPrompt}`);
  return animationPrompt;
}

function sanitizeForFilename(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
}

async function generateAvatarVideo(imagePath, apiKey, outputDir, animalType, playerName) {
  const imageBuffer = fs.readFileSync(imagePath);
  const base64Image = imageBuffer.toString('base64');
  const mimeType = imagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';

  // Step 0: Analyze image with Gemini to craft a tailored prompt
  let animationAction = await analyzeImageForPrompt(base64Image, mimeType, apiKey);

  if (!animationAction) {
    animationAction = 'The character leaps into the air with a triumphant fist pump, landing with a victory pose, bursting with joy after winning the game.';
  }

  const prompt = `${animationAction} Do NOT change the art style, colors, or design of the character — preserve every visual detail faithfully. Set the scene in a vibrant, colorful jungle background with lush tropical leaves, vines, and warm golden lighting. The character should be the clear focus, centered in frame, with the jungle as a rich atmospheric backdrop.`;

  console.log('[Gemini] Starting video generation...');
  console.log(`[Gemini] Model: ${VEO_MODEL}`);
  console.log(`[Gemini] Animal: ${animalType || 'unknown'}`);
  console.log(`[Gemini] Prompt: ${prompt}`);
  console.log(`[Gemini] Image: ${imagePath} (${(imageBuffer.length / 1024).toFixed(1)}KB)`);

  // Step 1: Request video generation via predictLongRunning endpoint
  const generateResponse = await fetch(
    `${GEMINI_API_BASE}/models/${VEO_MODEL}:predictLongRunning`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      instances: [{
        prompt,
        image: {
          bytesBase64Encoded: base64Image,
          mimeType: mimeType,
        },
      }],
      parameters: {
        aspectRatio: '16:9',
        durationSeconds: 8,
      },
    }),
  });

  if (!generateResponse.ok) {
    const err = await generateResponse.text();
    throw new Error(`Gemini API error: ${generateResponse.status} - ${err}`);
  }

  const operation = await generateResponse.json();
  const operationName = operation.name;

  if (!operationName) {
    console.log('[Gemini] Full response:', JSON.stringify(operation).slice(0, 500));
    throw new Error('No operation name returned from Gemini API');
  }

  console.log(`[Gemini] Operation started: ${operationName}`);

  // Step 2: Poll for completion
  let result = null;
  const maxAttempts = 60;
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise(resolve => setTimeout(resolve, 5000));

    const pollResponse = await fetch(
      `${GEMINI_API_BASE}/${operationName}`, {
      headers: { 'x-goog-api-key': apiKey },
    });

    if (!pollResponse.ok) {
      const err = await pollResponse.text();
      console.error(`[Gemini] Poll error (attempt ${i + 1}):`, err);
      continue;
    }

    const pollResult = await pollResponse.json();

    if (pollResult.done) {
      result = pollResult;
      console.log('[Gemini] Generation complete!');
      break;
    }

    if (i % 6 === 0) {
      console.log(`[Gemini] Still generating... (${(i * 5)}s elapsed)`);
    }
  }

  if (!result) throw new Error('Video generation timed out after 5 minutes');
  if (result.error) throw new Error(`Generation failed: ${JSON.stringify(result.error)}`);

  // Step 3: Extract and download the video
  console.log('[Gemini] Extracting video from response...');
  console.log('[Gemini] Response keys:', JSON.stringify(Object.keys(result.response || {})));

  let mp4Buffer = null;

  const genVideoResp = result.response?.generateVideoResponse;
  if (genVideoResp?.generatedSamples?.[0]?.video?.uri) {
    mp4Buffer = await downloadVideo(genVideoResp.generatedSamples[0].video.uri, apiKey);
  }

  if (!mp4Buffer) {
    const directSamples = result.response?.generatedSamples;
    if (directSamples?.[0]?.video?.uri) {
      mp4Buffer = await downloadVideo(directSamples[0].video.uri, apiKey);
    }
  }

  if (!mp4Buffer) {
    const predictions = result.response?.predictions;
    if (predictions?.[0]?.bytesBase64Encoded) {
      mp4Buffer = Buffer.from(predictions[0].bytesBase64Encoded, 'base64');
    }
  }

  if (!mp4Buffer) {
    console.error('[Gemini] Unexpected response:', JSON.stringify(result.response).slice(0, 2000));
    throw new Error('Could not extract video from API response');
  }

  // Step 4: Save raw MP4
  const timestamp = Date.now();
  const nameSlug = playerName ? sanitizeForFilename(playerName) : (animalType || 'unknown');
  const mp4Path = path.join(outputDir, `raw-${nameSlug}-${timestamp}.mp4`);
  fs.writeFileSync(mp4Path, mp4Buffer);
  console.log(`[Gemini] Raw MP4 saved: ${mp4Path} (${(mp4Buffer.length / 1024).toFixed(1)}KB)`);

  // Step 5: Try rembg post-processing for transparent WebM
  const webmPath = path.join(outputDir, `avatar-${nameSlug}-${timestamp}.webm`);
  console.log('[Gemini] Starting background removal...');

  try {
    await runRemoveBg(mp4Path, webmPath);
    // Clean up raw MP4 — we have the WebM
    try { fs.unlinkSync(mp4Path); } catch (e) { /* ignore */ }
    return { videoPath: webmPath };
  } catch (err) {
    console.warn(`[Gemini] Background removal failed: ${err.message}`);
    console.warn('[Gemini] Falling back to raw MP4');
    // Rename raw MP4 to final name
    const fallbackPath = path.join(outputDir, `avatar-${nameSlug}-${timestamp}.mp4`);
    fs.renameSync(mp4Path, fallbackPath);
    return { videoPath: fallbackPath };
  }
}

function runRemoveBg(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'remove_bg.py');
    const proc = execFile('python3', [scriptPath, inputPath, outputPath], {
      timeout: 300000, // 5 minute timeout
    }, (error, stdout, stderr) => {
      if (stdout) console.log(stdout);
      if (stderr) console.error(stderr);
      if (error) {
        reject(new Error(`Background removal failed: ${error.message}`));
      } else {
        resolve();
      }
    });

    // Stream output in real-time
    proc.stdout.on('data', (data) => process.stdout.write(data));
    proc.stderr.on('data', (data) => process.stderr.write(data));
  });
}

async function downloadVideo(uri, apiKey) {
  console.log(`[Gemini] Downloading video...`);

  let response = await fetch(uri, {
    headers: { 'x-goog-api-key': apiKey },
  });

  if (!response.ok) {
    const separator = uri.includes('?') ? '&' : '?';
    response = await fetch(`${uri}${separator}key=${apiKey}`);
  }

  if (!response.ok) throw new Error(`Failed to download video: ${response.status}`);

  const buffer = Buffer.from(await response.arrayBuffer());
  console.log(`[Gemini] Video downloaded: ${(buffer.length / 1024).toFixed(1)}KB`);
  return buffer;
}

module.exports = { generateAvatarVideo };

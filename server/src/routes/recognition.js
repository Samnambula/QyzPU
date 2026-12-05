// Recognition (owner: Askar, docs/team/01-askar.md): photo + text → attributes, and embeddings for matching.
import express from 'express';
import { join } from 'node:path';
import { analyzeImage, textEmbeddings } from '../ai.js';
import { describeEn, extractFromText, mergeAttrs } from '../attrs.js';
import { str, upload, UPLOADS } from '../common.js';

export const recognitionRouter = express.Router();

/** Photo + text → suggested attributes the user then confirms or corrects. */
recognitionRouter.post('/analyze', upload.single('photo'), async (req, res) => {
  const text = str(req.body.text, 3000, 'Текст') ?? '';
  const fromText = extractFromText(text);
  const fromImage = req.file ? (await analyzeImage(req.file.path))?.attrs ?? {} : {};
  res.json({ photo: req.file?.filename ?? null, attrs: mergeAttrs(fromText, fromImage), fromText, fromImage });
});

export async function embeddingFor(ad) {
  if (ad.photo) return (await analyzeImage(join(UPLOADS, ad.photo)))?.embedding ?? null;
  // No photo (typical for "хочу приютить"): describe the dream pet in words and match it against photos.
  if (ad.category === 'adopt_wish') return (await textEmbeddings([describeEn(ad.attrs)]).catch(() => null))?.[0] ?? null;
  return null;
}

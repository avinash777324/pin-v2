# Pincode Search + Price Calculator (Vercel) - v2

This package includes:
- Normal service pricing (<5kg and >=5kg) hardcoded exactly from provided PNGs.
- Urgent service pricing read from `urgent.xlsx`.
- Pincode category detection from `Pincode_TAT_Details_15-7-2025--11-55-04.xlsx`.
- Result area shows a semi-transparent background image (DTDC) only behind results.

## How to use
1. Extract the ZIP.
2. Ensure `api/data/` contains your Excel files (they are already included if uploaded earlier):
   - `Pincode_TAT_Details_15-7-2025--11-55-04.xlsx`
   - `urgent.xlsx`
3. Install dependencies:
   ```bash
   npm install
   ```
4. Run locally (optional):
   ```bash
   npm run start
   ```
5. Deploy to Vercel:
   - `vercel login`
   - `vercel` (follow prompts) or use dashboard to import the folder.

## Notes
- Weight input is in **kg** (decimal allowed).
- Urgent overflow uses the last band's rule or per-kg rate when available (as you requested).
- If a pincode is not found in `Pincode_TAT_Details...xlsx`, the site will return 'Pincode not found' (no manual fallback).
- The background image is placed in `public/images/bg.png` and displayed only inside the results box (semi-transparent).

If you want further tweaks (styling, mapping rules, or stricter destination matching), tell me which change you prefer and I'll update the package.

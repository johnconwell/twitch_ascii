# Twitch ASCII: Design Spec

Technical design for the program described in [README.md](README.md).

**Status:** implemented in [twitch_ascii.html](twitch_ascii.html). Testing in real Twitch chat (steps 1 and 8 of the [implementation plan](#implementation-plan)) is still to do.

## Decisions

| Topic | Decision |
| --- | --- |
| Implementation | Single HTML file that opens in the browser |
| Light or dark dots | Lit dots represent light areas by default; an Invert checkbox swaps them |
| Threshold or dithering | Both, chosen from a pull-down menu |
| Tall images | Shrink to fit, never crop |
| Line width | 30 characters, relying on chat to wrap each line correctly |

## Requirements

| Area | Requirement |
| --- | --- |
| Launch | Double-click `twitch_ascii.html`. No command line, installation, or network access. |
| Input | PNG, JPG, JPEG |
| Output width | Exactly 30 characters on every line |
| Output height | At most 15 lines, including the blank first line |
| Characters | Unicode Braille Patterns only (U+2800 to U+28FF), apart from line separators |
| First line | Always blank |
| Controls | Brightness slider, contrast slider, Invert checkbox, Style menu; all update the preview in real time |
| Copy | A button that copies the full text block to the clipboard |

## Architecture

Everything ships in `twitch_ascii.html`, with inline CSS and JavaScript and no external resources. There is no build step.

The JavaScript has two parts:

- **Conversion core:** pure functions that turn pixel data and settings into text. They do not touch the page, so they can be tested outside a browser.
- **Page code:** loads images, reads the controls, updates the preview, and copies the result.

## Output geometry

Each Braille character is a grid of dots, 2 wide and 4 tall.

- Width: 30 characters × 2 = **60 dots**
- Height: 14 picture lines × 4 = **56 dots** at most (15 lines minus the blank one)

The blank line is 30 × U+2800 (Braille blank), not ordinary spaces. This satisfies the width and character rules, and U+2800 is not classed as whitespace, so standard trimming should not remove it.

A full block is 15 × 30 = 450 characters plus 14 separators, or **464 characters**. This fits Twitch's 500-character message limit.

### Line wrapping

Lines are joined with a newline (`\n`). Twitch messages are a single line, so the pasted newlines are expected to become spaces. Chat should then wrap at those spaces, because two 30-character groups do not fit side by side in a normal chat column.

This fails if the column is too narrow for 30 characters, which splits groups, or wide enough for two groups. It also depends on the viewer's font and client, so it must be tested in real chat (step 1 of the [implementation plan](#implementation-plan)).

## Conversion pipeline

### Once per image

1. **Decode** the file through an object URL and an `<img>` element. Current browsers apply EXIF rotation automatically.
2. **Resize** with a canvas. The scale is `min(60 / width, 56 / height)`, with each resulting side rounded and at least 1 dot. Small images are enlarged to fit. For large reductions, halve the image repeatedly before the final resize to avoid jagged results.
3. **Pad** to 60 dots wide, centering the picture, and pad the height to a multiple of 4.
4. **Convert to grayscale:** `0.299 R + 0.587 G + 0.114 B`.
5. **Mark empty dots:** padding and pixels less than 50% opaque. These always stay off, even when inverted.
6. **Store the mean gray value** `m` of the non-empty dots, for the contrast calculation.

### On every settings change

At most 60 × 56 = 3,360 dots are processed, so this can run on every slider event.

1. **Adjust** each gray value `v`, with brightness `b` and contrast `c` both ranging from −100 to 100 and defaulting to 0:

   ```text
   B  = 2.55 × b
   C  = 2.55 × c
   f  = 259 × (C + 255) / (255 × (259 − C))
   v' = clamp(round(f × (v − m) + m + B), 0, 255)
   ```

   Contrast pivots on the image mean `m` rather than on 128. With a pivot of 128, the contrast slider would do nothing in Solid style at default brightness, because no value would cross the threshold.

2. **Invert** if checked: `v' = 255 − v'`. This happens before dithering.
3. **Reduce to on/off dots** using the selected style:

   | Style menu | Method |
   | --- | --- |
   | Shaded (default) | Floyd–Steinberg dithering; error is not passed into empty dots |
   | Solid | Threshold: on when `v' ≥ 128` |

4. **Encode** each 2 × 4 cell as one Braille character.
5. **Assemble** the blank line and picture lines, joined with `\n`.

### Braille encoding

The character is `U+2800 + sum of the bits for the dots that are on`:

| | Left column | Right column |
| --- | --- | --- |
| Row 1 | `0x01` | `0x08` |
| Row 2 | `0x02` | `0x10` |
| Row 3 | `0x04` | `0x20` |
| Row 4 | `0x40` | `0x80` |

## User interface

- **Open image:** a file picker limited to PNG and JPEG. If a file cannot be decoded, show an error and keep the current image.
- **Settings:** the four controls, disabled until an image is loaded. Settings are kept when a new image is opened.
- **Preview:** light text on a dark background, matching Twitch's dark theme. When Invert is checked, it switches to dark text on a light background. Lines never wrap in the preview.
- **Copy:** uses `navigator.clipboard.writeText`, falling back to selecting the text and calling `document.execCommand('copy')`. Shows a brief confirmation, or an error if both fail.

## Implementation plan

Each step ends with a check. Steps 2–7 are complete. Step 1 was skipped because it needs a Twitch account, so it is still open, along with step 8.

1. **Test wrapping in Twitch chat.** Hand-make a 15-line block of 30-character lines and send it in a real chat. Try desktop browser and mobile, and common third-party clients if available.
   *Done when:* the separator and 30-character width are confirmed, or this spec is updated with what works.
2. **Create the page skeleton.** Add `twitch_ascii.html` with the layout, controls, and preview area.
   *Done when:* double-clicking it opens the page with no console errors.
3. **Build Braille encoding and assembly.** Write the core functions that turn a dot grid into the final text block.
   *Done when:* tests confirm each dot's bit, 30-character lines, the blank first line, and a maximum of 464 characters.
4. **Load and prepare images.** Implement the once-per-image steps and error handling.
   *Done when:* wide, tall, tiny, very large, rotated, and transparent images all produce a correctly sized grid.
5. **Add adjustment and Solid style.** Implement brightness, contrast, invert, and thresholding, then connect them to the preview.
   *Done when:* every control visibly changes a photo in real time, and empty dots stay off when inverted.
6. **Add Shaded style.** Implement Floyd–Steinberg dithering and connect the Style menu.
   *Done when:* a gradient image shows a smooth change in dot density, and switching styles updates the preview.
7. **Add copying.** Implement the clipboard call, fallback, and confirmation message.
   *Done when:* the pasted text exactly matches the preview in Chrome, Edge, and Firefox with the file opened by double-click.
8. **Test end to end and release.** Paste real photos and logos into Twitch chat, polish the layout, and remove the status note from the README.
   *Done when:* every README feature works as described.

Tests for the conversion core are in [tests/core.test.js](tests/core.test.js). They are a development tool only and are not needed to run the program. Run them with `node --test tests/core.test.js`.

## Alternatives considered

| Option | Why it was not chosen |
| --- | --- |
| Python packaged as an `.exe` | Larger download, slow startup, and possible antivirus false positives |
| C# desktop app | Windows only, and needs a build step |
| Tauri | More complex tooling without adding a required feature |
| Electron | Very large for such a small program |

The chosen option's main drawback is running in a browser tab. If a separate window becomes important, the same code can be reused in Tauri.

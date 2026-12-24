# Elaia — Handpan Player

A standalone 3D handpan player with a minimal performance view and a direct
instrument editor. Served from `/Elaia-handpan-player/`; no build step,
framework, external texture downloads, or runtime package installation.

From the repository root:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open `http://127.0.0.1:8080/Elaia-handpan-player/`. Audio requires a user
gesture and HTTPS or localhost. Static hosting, including GitHub Pages, works.

## Publishing

Live URL: <https://manicardifrancesco.github.io/handpan/Elaia-handpan-player/>.

The repository's [Pages workflow](../.github/workflows/pages.yml) publishes
every push to `master`, with a manual rerun available in GitHub Actions.
It uploads the static repository root without a build step, retaining the
existing synthesizer and singing trainer routes. Deploy the root rather than
this folder alone: Elaia imports `../src/` modules, and the audio engine loads
`src/dsp/handpan-processor.js`.

HTML, ES modules, fonts, and geometry use relative paths, so they resolve under
the `/handpan/` project prefix. Share links retain the current URL and encode
the layout in its fragment; no server routing is needed. Temporary Ayasa audio
previews remain external, with local synthesis as fallback.

The fallback synth uses exact fundamental, octave, and twelfth frequencies,
including at 432 Hz. The shared model's optional `idealPartials` setting is
included in the published site; other instruments retain their existing tuning.

## Playing

- Tap a 3D tone field or note button; multiple fingers can play together.
- Tap bare steel for a finger slap. Force, position, and shell affect its sound.
- Drag to orbit, scroll or pinch to zoom; Top and Bottom give exact zenith views.
  Pos 1 places one outer field toward the player; Pos 2 offsets the outer ring
  by half its first interval, retaining the ding and inner cluster. Both shells
  turn together. The eye button shows/hides bottom-note outlines and labels
  directly through the top shell, following the actual 3D projection. Exposed fields from either shell remain playable
  in angled views; the nearest visible surface determines the hit.
- Choose one of 15 Ayasa instruments with measured field positions,
  varied sizes, convex/concave caps, and 13–22 notes across both shells.
  D Aegean 18 is the default. The earlier generated presets are removed.
- F2 Low Pygmy 17 and 16 are also in the library. Ayasa publishes no F2 Pygmy
  model: these use the makers' common tunings on measured Ayasa fields.
- Chords and Progressions share three questions, remembered on the device:
  - Sound: Major/minor lists the plain chords, Rich the suspended, seventh, and
    other longer ones, Both puts them side by side.
  - Level: Easy is three notes with at most one on the bottom shell. Medium is
    mostly four, Hard mostly five. Every note past three and every bottom note
    makes a chord harder, the small bottom notes more than the big ones.
  - Play on: the top shell, the top shell with its two big bottom notes (their
    names are on the button), or all notes. Instruments with two bottom notes or
    fewer skip the middle step.
  When nothing fits, the page offers the nearest choice that does.
- Each chord has one button. Its dots show where its notes lie between the
  instrument's lowest and highest note. A chord stands on a big low note (the
  ding, the lowest note, or anything up to E3), on its root where it can, and
  the rest opens evenly towards the top of the range, repeating a chord note
  higher up when there is room. A seventh or ninth chord may leave out its fifth.
- Full sweep arpeggiates every matching field of the chosen part across all
  octaves, including equal pitches on both shells. Notes ascend at 180 ms each
  and their fields stay marked on the instrument; bottom fields show through the
  top. Manual playing during the arpeggio, damping, or another sequence cancels it.
- Progressions builds chord loops the instrument can play. A feeling, the
  number of chords, and the kind of chords give a first idea; New idea offers
  another and the arrow brings back the last one. A loop keeps its chords when
  their kind changes: F minor becomes Fm7 in Rich, and new loops in Both alternate
  plain and rich chords. Under each chord, Minor, Major, or Open (suspended)
  fixes its quality. Tapping a chord plays it, suggests replacements, and lets it
  stand on another low note. Play loop repeats the chords at three speeds and marks
  each one on the instrument while you play over it. The last loop is
  remembered on the device.
- Rhythm sets how a loop is played: Even, 5 + 7 (the default), 7/8, 5/8, 3-3-2,
  6/8, 4/4, or Spacious. Low notes carry the accents, higher notes roll in
  between, and slaps and ghost touches on the shell fill the gaps; the last
  chord plays a short turn back to the first. The dots show each step: large
  for low notes, small for higher ones, rings for slaps.
- Note and chord names use flats in flat keys (F minor, D minor) and sharps
  elsewhere.
- Played fields glow warm yellow where visible, while their hidden portions
  produce a soft blue pulse through the nearer steel. Both appear together
  for partly visible notes, including when the field's own curved shell hides
  part of it. The glow follows rotation and zoom; damping clears both colors.
- Nine chords are listed first, common ones on low notes leading; Show all lists
  the rest.
- Listen → Top notes, Bottom notes, or All notes plays every chosen field
  from lowest to highest, one note every 600 ms. Stop, tapping the active
  demo again, manual playing, or entering Customize ends the sequence.
  Switching demos starts the new sequence from its lowest note.
  Required recordings finish loading before the sequence begins.
- Adjust volume and room ambience or damp all notes.
- Choose a finish: twelve colours (plain steels, tinted ones, and two that
  change from centre to rim), a polished, satin or matte surface, and a
  decoration: spiral, rings, mandala, dots, flower of life, sun rays,
  hammered, or two-tone notes. Every combination works, on both shells.
- Keyboard: Space, A–;, Q–P, then Z–N and punctuation. Shift softens strikes,
  Alt increases force, and M damps. The keyboard button shows assignments.

## Editing

Customize is a single on/off toggle; the separate Play button is removed. Layout contains direct field editing;
Sound & tuning contains 440/432 Hz, volume, ambience, and finish.
Transpose remains beside the instrument in both modes. Its arrows skip
whole-instrument keys containing the excluded B♭4 or notes outside the allowed
range. Existing physical geometry stays in place; a field crossing above E5
becomes circular and pure, and its previous lower-register geometry is restored
when it crosses back. This state is retained in saved/shared layouts. The instrument remains
playable in Sound & tuning so changes can be auditioned immediately.

Select a field on the model or note list to set its pitch, step by a semitone,
audition it, or remove it. Shell membership is displayed without a transfer control.
Field geometry discloses convex/concave shape, read-only tonefield/dimple
dimensions, and rotation. There is no size slider. New and retuned fields use
the supplied Elaia dimensions; notes above E5 are circular pure tones. The desktop inspector scrolls
independently; on phones a single editor sheet sits below the instrument.
The header's + button opens Add notes; undo, redo, and Save remain in that header.
In Play, the phone note palette follows the viewed shell; Chords and Progressions have their own tabs.
Drag any field directly in Layout; no tool change is needed. Right or middle
mouse dragging always orbits the camera. Add notes stays open after every
addition. Follow scale suggests missing published notes first, then continues
upward through the selected scale. Tap Add repeatedly without reopening the
panel or choosing each pitch; Done opens the last field's editor. Turn off
Follow scale to repeat a chosen pitch. Unassigned places silent fields whose
pitches can be chosen later; it is also the default when a custom document
has no identifiable scale.

Vacant published positions retain their centres and receive the specified
pitch dimensions, provided the full-size field fits.
Once those positions are occupied, the inner mutant cluster grows from one
centred field to a symmetric pair, then three-, four-, and five-field wedges.
The cluster rearranges when fields are added or removed; outer fields retain
their measured positions. Inner fields retain their full physical dimensions. An addition is rejected
when it cannot fit; the player never shrinks it to force placement.
A manual drag or rotation takes over the layout: subsequent additions use free space and leave existing
fields untouched. Undo restores automatic placement. Placement mode and
automatic slot metadata survive saving, sharing, and reloading.

Drag a newly added field to adjust it. Elliptical fields stay parallel or
perpendicular to the rim while moving. New G♯2–B♭3 fields have tangential major
axes; B3–E5 have radial major axes. Pitch changes apply the new dimensions
atomically and are rejected if the larger field has insufficient room. Placement
reserves room around other fields, the rolled rim, and the bottom sound port.
The added field stays selected. Layouts can contain 1–48 fields; assigned
pitches use F2–E6, excluding B♭4. Bottom notes start at G♯2. Unassigned fields are excluded from recorded
audio, chords, and demos.

Original appears beside the instrument heading after customization or
transposition. It restores the selected factory instrument's notes, positions,
sizes, and shapes, retaining reference tuning and finish. The reset is one
undoable action. Reset layout in the editor has the same behavior.

Edits, tuning, removal, preset changes, and dragging support 50 levels of
undo/redo; one slider or drag gesture creates one history entry. Ctrl/Cmd+Z
undoes, Ctrl/Cmd+Shift+Z redoes, and Escape leaves editing.

Dragging and rotation changes retain the full mesh and normal-map
resolution. Only the old/new field regions are resampled and uploaded.
Stationary regions keep their baked detail, and the updated normal map is
reused on release. Local cap tessellation is refreshed when the gesture ends.

## Saving and sharing

The current instrument is remembered locally. Named instruments are stored in
the browser on the current device. Save & get link immediately opens a
recreation URL for that named version. Saved collection entries also have a
Share button. Export/import uses validated JSON.

`?preset=<id>` opens a library instrument, for example `?preset=f2-low-pygmy-17`.

Share links encode the entire layout in the URL fragment: pitches, shell
membership, XY positions, size, aspect ratio, rotation, cap shape, source
geometry references, concert pitch, and finish. They need
no server storage or account. Link length depends on field count; JSON export
is available for messaging services that limit URL length. Opening a link
loads its instrument; editing it replaces the fragment and saves the current
layout locally.

The app's host must be reachable by the recipient. Localhost links recreate
layouts on the same machine; the share dialog explains this when running
locally. Serve the app on a public static host to share with other people.

Device storage and clipboard restrictions are reported in the interface.
Clearing browser storage clears saved instruments; exported files and shared
links remain usable.

## Published geometry and preview sound

The library contains only Ayasa D Aegean 18/20, D Kurd 13/19,
F♯ Low Pygmy 21, E Amara 20, D Ashakiran 19, B2 Aavartan 17,
F♯2 Nordlys 16, C Ashakiran 17, B3 Pygmy 20, F♯ Kurd 22, and
three Elements instruments.

`layouts.mjs` records the primary source URL for each model. The geometry
was retrieved 10 November 2026 from the manufacturer's publicly served
model definitions:

- [Ayasa collection](https://ayasainstruments.com/collections/handpans)
- [D Aegean 18 definition](https://ayasainstruments.com/cdn/shop/t/4/assets/d-aegean-18.model.json)
- [F♯ Low Pygmy 21 definition](https://ayasainstruments.com/cdn/shop/t/4/assets/fis-low-pygmy-21.model.json)

The 265 source fields retain pitches, shell membership, centres, outer/inner contours,
axes, type/drawn metadata, field planes and frames, convex tier radii/heights,
and concave dimple radii/depths. Source shell profiles determine the body.
Elaia narrows the gu mouth to 18% of the shell radius (a 95.4 mm opening on a
530 mm body), with a rounded collar joining the original underside profile.
D Aegean 18 has convex D3/F♯3 on top and B2/E3/G♯3
underneath; the renderer does not assume that only the central ding is convex.

Geometry is normalized by the source rim radius. Source `[X,Y,Z]` becomes
`[z,x,y]` in the app; the bottom stays in the same coordinate system when
flipped. Contours are packed at 0.01 mm precision; shell profiles retain
float32 precision. Rounded caps, blending, lighting and materials use Elaia's
own rendering implementation. This is measured procedural geometry, not a
photographic scan or an exact reproduction of Ayasa's lighting shader.
Ellipses remain convenient handles for editing and collision checks; the
visible oval factory field shoulders follow the actual source contours.
Factory notes above E5 use Elaia’s circular dimensions and dimples while
retaining their original recording references. New and retuned fields use
procedural ellipses/circles with the specified dimple axes. The arbitrary
6% reduction in field size has been removed.

`COMPOSED_LAYOUTS` holds F2 Low Pygmy 17 (the inventory shared by Yishama,
HandpanWorld and SubtleSounds) and 16 (Mudra). Their body and ding come from
F♯2 Nordlys 16; each other field borrows a measured Ayasa field of the same
pitch, or one a semitone away for D♯3, A♯3 and C♯4. Angular positions are
Elaia's own, not a manufacturer's; the left and right sides of the bottom shell
follow a real F2 Low Pygmy. The F2 ding plays the F♯2 recording one
semitone down, because no F2 recording is published.

Unedited obsolete factory sessions reopen as the corrected Ayasa preset.
Custom layouts, renamed instruments, saved collection entries and shared links
keep their documents. Factory refresh does not overwrite a changed field or
renamed saved instrument.

`samples.mjs` maps every preset note to the recording used by Ayasa's player,
including its attack offset. D Aegean and several others use a generic note
bank; E Amara, D Kurd 19, F♯ Low Pygmy and F♯ Kurd also have dedicated samples.
These remote MP3s are temporary preview sound. No audio files are bundled.
Replace the manifest URLs and note mappings with your own recordings when
ready. Public availability is not a grant of a redistribution license.

Only the selected instrument preloads, with three concurrent requests.
Offline decoding prepares recordings before the first gesture; playback still
requires a gesture. The current bank stays resident. Older banks are evicted
to keep decoded memory within 32 MB where the current bank permits.
Loaded previews play
polyphonically, follow 432/440 Hz and transposition, pan with their fields, and
respond to damping. A strike during loading waits for its recording rather
than changing timbre; damping or changing the layout cancels waiting strikes.
Recordings are used automatically; if one fails, the physical model fills that
gap. Older layouts with a saved sound preference also follow this default.
Remote previews require an internet connection; geometry
and the physical model are self-contained.

## Implementation

- `model.mjs`: presets, layout schema, placement, transposition, audio ordering,
  and Unicode-safe URL serialization.
- `layouts.mjs`, `geometry-data.mjs`, `geometry.mjs`: source-attributed
  manufacturer layout and complete physical geometry, with compact decoding.
- `surface.mjs`: measured shell profiles, contour shoulders, tilted field
  planes, two-tier domes, and dimples. Caps displace along their field normal.
  A field keeps the depth measured on its own instrument wherever it is placed,
  and its flat area never rises above the shell; only a dome may.
- `renderer.js`: native WebGL, both shells, rolled rim, sound port,
  original studio reflections, picking, orbit and strike lighting.
  Fine normals are baked locally into a 16-bit normal atlas, independently
  of mesh density. Cap regions receive local mesh refinement; dragging keeps
  full detail and updates only the affected surface regions. Mobile uses a 768-pixel
  normal map per shell, desktop 1024. Pixel density is capped at 2, hidden
  faces are culled, and GPU drawing stops when idle.
- `supersampler.mjs`: antialiasing for reflections, which the browser's own
  only smooths at the outline. After loading, the player times a few frames
  and draws 4 to 64 samples per pixel, whichever stays under 4 ms; slower
  devices, and software rendering, keep drawing directly. Samples come from a buffer up to four times
  larger per side, drawn repeatedly with sub-pixel shifts, and are averaged
  in linear light. A run of slow frames lowers the number until a later,
  quieter measurement restores it; idle frames between the movements of a
  slow drag do not count. Measuring again never lowers it, because an idle
  GPU runs far below its speed. A much larger window is measured afresh.
- `finishes.mjs`: colours, surfaces and decorations as data, with the rules
  that keep them valid in saved and shared layouts.
- `decorations.mjs`: the decorations as vector drawings that follow each
  instrument's own notes, and the hammer marks.
- `decoration-map.mjs`: puts them in a texture, 4096 pixels per shell on a
  desktop, redrawn when the notes move. The shader turns the drawn area into
  engraving, grooves, dents or notes of another colour.
- `finish-picker.js`: the Finish panel, shared with Sound & tuning.
- `fine-detail.mjs`, `fine-worker.js`: on devices that draw 16 samples or
  more, workers prepare a 4096-pixel normal map per shell and a denser mesh
  along the edges of domes and dimples once the instrument stops changing.
- `shell-mesh.mjs`, `normal-map.mjs`: the triangles and the encoded normals,
  shared by the page and the workers.
- `audio.js`, `sample-player.mjs`, `samples.mjs`: recorded preview playback
  with bounded caching and a physical-model fallback. The repository's
  AudioWorklet supplies tuned modal synthesis, shell/cavity percussion,
  sympathetic resonance, stereo placement and convolution reverb.
- `playback.mjs`: all-register chord arpeggios and ordered shell demo sequences.
- `chord-choice.mjs`: the kinds of chords a player can ask for, and which fields
  each part of the instrument has.
- `voicings.mjs`: the instrument's low notes, the three- to five-note shapes that
  stand on them, how hard each is, and smooth movement between consecutive chords.
- `chord-panel.js`: the three questions, the chord list, and stored choices.
- `rhythms.mjs`: the loop patterns, one line of text each, and their steps.
- `progressions.mjs`: scores every playable loop by its distance from a home
  chord, the steps between chords, the low notes, and the mood; replacements and descriptions.
- `progression-panel.js`: the Progressions tab, its loop, and stored choices.
- `spelling.mjs`: sharp or flat names from the instrument's key.
- `tonefields.mjs`: the Elaia dimension table, pitch restrictions, provisional
  Ayasa measurements for C3/G♯5, and rim-aligned field orientations.
- `arrangement.mjs`: scale-following additions, default slots, symmetric
  inner clusters, manual-placement recognition, and factory restoration.
- `shell-tap.mjs`: original finger-slap synthesis with filtered contact noise,
  a low pitched body, and a short fingertip transient. One small noise buffer
  is reused; voices are bounded and disconnect after playback.
- `app.js`: performance controls, editor, accessible dialogs, local collection,
  importing/exporting, sharing, keyboard, and multi-touch input.
- `fonts/`: self-hosted DM Sans, with its SIL Open Font License.

Tab hiding silences the instrument and suspends audio. The next playing
gesture resumes it. Browsers without WebGL retain the note buttons and audio.
The visual surface is procedural, not a scan of a manufactured instrument.
Real phone GPU, touch latency, and Safari behavior should be checked on the
target devices before production release.

## Validation

```sh
node tests/elaia.test.mjs
node tests/elaia-supersampler.test.mjs
node tests/elaia-finishes.test.mjs
node tests/elaia-browser.test.cjs http://127.0.0.1:8080
node tests/elaia-samples-browser.test.cjs http://127.0.0.1:8080
node tests/elaia-arrangement-browser.test.cjs http://127.0.0.1:8080
node tests/elaia-visibility-browser.test.cjs http://127.0.0.1:8080
node tests/elaia-specs-browser.test.cjs http://127.0.0.1:8080
node tests/elaia-progressions-browser.test.cjs http://127.0.0.1:8080
node tests/elaia-antialiasing-browser.test.cjs http://127.0.0.1:8080
node tests/elaia-finishes-browser.test.cjs http://127.0.0.1:8080
```

The browser test requires Playwright. Set `PW` to an installed Playwright
package path if it is not available through Node's module resolution.
`SHOTS` selects a screenshot output directory.

The model test checks every preset, both shells, complete chord arpeggios, demo ordering,
tuned partials, automatic clusters, silent fields, manual-placement persistence, custom
ordering, placement restrictions, Unicode serialization, and malformed input.
The browser test uses real Chromium WebGL and AudioWorklet output, measures a
432 Hz note, and exercises editing, storage, links, importing/exporting,
touch chords, responsive layouts, exposed notes across both shells, and the
no-WebGL fallback. The sample test decodes a real Ayasa D3 MP3, verifies its
playback frequency, retuning and damping, and simulates a failed download.
It caches that one source recording in `/tmp`; `SAMPLE_FIXTURE` can point to
an existing copy for an offline run.

The supplied specification decisions and remaining dimension gaps are recorded
in [Specification notes](spec-notes.md). The specs browser test covers pitch
limits, dimension changes and undo, playing positions, exact zenith cameras,
the bottom overlay, persistence, and phone controls.

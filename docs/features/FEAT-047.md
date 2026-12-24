# FEAT-047 — Mobile flowing page editor (draft)

## Intent
The mobile editor runs the shared FEAT-046 editor inside a WebView so typing, formatting, the photo tray and text wrap match the web exactly. Native chrome provides the toolbar above the keyboard, the photo tray sheet and saving with local recovery. Adds `react-native-webview` (approved 2026-12-13).

## REQs (draft)
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-151 | Load the shared editor bundle offline in a WebView and exchange content, selection state and commands through a typed message bridge | COMP-09 |
| REQ-152 | Keyboard toolbar for formatting; photo tray sheet using the device photo picker; tap a photo to place it at the cursor | COMP-09 |
| REQ-153 | Save, retry, conflict and local recovery behave as in FEAT-028 | COMP-09 |
| REQ-154 | Mobile reader renders flow pages with wrap and pagination | COMP-09 |

## Open questions
- none

## Paths
- apps/mobile/components/editor/flow/FlowEditorWebView.tsx (planned)
- apps/mobile/lib/flow-bridge.ts (planned)
- tests/acceptance/feat-047-mobile-flow-editor.test.ts (planned)

// COMP-11 (FEAT-046): the TipTap extensions for flow content, shared by the web editor and the reader.
export { isSafeLinkHref } from "./links";
export { keptNodeCount, moveOverflow } from "./overflow";
export {
  FloatImage, FLOAT_ALIGNS, HIGHLIGHT_COLORS, TEXT_TYPES, clampWidth, flowExtensions, floatImageStyle, imageSrc,
  type FloatAlign, type HighlightColor,
} from "./extensions";
export { flowSchema, parseFlowDOM, renderFlowHTML, renderFlowNodesHTML } from "./render";
export { flowDocFromEditor } from "./normalize";
export { EditorFloatImage, FLOAT_DRAG_TYPE, PHOTO_DRAG_TYPE } from "./float-image-view";
export { Editor, type JSONContent } from "@tiptap/core";
export { NodeSelection, TextSelection } from "@tiptap/pm/state";

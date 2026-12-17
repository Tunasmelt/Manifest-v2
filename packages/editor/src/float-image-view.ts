import type { Editor, NodeViewRendererProps } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { FloatImage, clampWidth, floatImageStyle, imageSrc } from "./extensions";

// The editor's float image (REQ-157): selected on click, moved by dragging the photo, resized from its corner.
// The figure keeps the reader's markup (figure > … > img); the frame around the photo is the resize handle while selected.

/** The drag type that carries a float image's document position. */
export const FLOAT_DRAG_TYPE = "application/x-manifest-float";
/** The drag type that carries a photo tray photo's storage path. */
export const PHOTO_DRAG_TYPE = "application/x-manifest-photo";

class FloatImageView {
  readonly dom: HTMLElement;
  private readonly frame: HTMLElement;
  private readonly image: HTMLImageElement;
  private node: PMNode;
  private readonly editor: Editor;
  private readonly getPos: () => number | undefined;
  private selected = false;
  private resize: { startX: number; startWidth: number; width: number; pageWidth: number } | null = null;

  constructor({ node, editor, getPos }: NodeViewRendererProps) {
    this.node = node;
    this.editor = editor;
    this.getPos = () => (typeof getPos === "function" ? getPos() : undefined);
    const document = editor.view.dom.ownerDocument;
    this.dom = document.createElement("figure");
    this.frame = document.createElement("span");
    this.frame.style.display = "block";
    this.frame.style.position = "relative";
    this.image = document.createElement("img");
    this.image.draggable = true;
    this.image.style.display = "block";
    this.image.style.width = "100%";
    this.frame.append(this.image);
    this.dom.append(this.frame);
    this.render();

    this.dom.addEventListener("mousedown", (event) => {
      if (event.button === 0 && !this.isResizeTarget(event)) this.select();
    });
    this.dom.addEventListener("click", () => { if (!this.resize) this.select(); });
    this.image.addEventListener("dragstart", (event) => {
      const pos = this.getPos();
      if (pos === undefined || !this.editor.isEditable) { event.preventDefault(); return; }
      event.dataTransfer?.setData(FLOAT_DRAG_TYPE, String(pos));
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    this.frame.addEventListener("pointerdown", (event) => this.startResize(event));
  }

  private isResizeTarget(event: Event) {
    return this.selected && event.target === this.frame;
  }

  private render() {
    const { storagePath, width, align, alt, blockId } = this.node.attrs;
    this.dom.setAttribute("data-float-image", "");
    this.dom.setAttribute("data-align", String(align));
    if (blockId) this.dom.setAttribute("data-block-id", String(blockId)); else this.dom.removeAttribute("data-block-id");
    this.dom.setAttribute("style", floatImageStyle(String(align), Number(width)));
    const src = imageSrc(String(storagePath));
    if (this.image.getAttribute("src") !== src) this.image.setAttribute("src", src);
    this.image.setAttribute("alt", String(alt ?? ""));
  }

  private select() {
    const pos = this.getPos();
    if (pos === undefined || !this.editor.isEditable) return;
    const { view } = this.editor;
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    view.focus();
  }

  private startResize(event: PointerEvent) {
    if (!this.isResizeTarget(event) || !this.editor.isEditable) return;
    event.preventDefault();
    event.stopPropagation();
    const width = Number(this.node.attrs.width);
    this.resize = { startX: event.clientX, startWidth: width, width, pageWidth: this.editor.view.dom.clientWidth || 1 };
    const document = this.dom.ownerDocument;
    const move = (moving: PointerEvent) => {
      if (!this.resize) return;
      const { startX, startWidth, pageWidth } = this.resize;
      this.resize.width = clampWidth(startWidth + ((moving.clientX - startX) / pageWidth) * 100);
      this.dom.setAttribute("style", floatImageStyle(String(this.node.attrs.align), this.resize.width));
    };
    const end = (ending: PointerEvent) => {
      move(ending);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      const finished = this.resize;
      this.resize = null;
      const pos = this.getPos();
      if (!finished || pos === undefined || finished.width === Number(this.node.attrs.width)) return;
      const { view } = this.editor;
      const tr = view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, width: finished.width });
      view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (!this.resize) this.render();
    return true;
  }

  selectNode() {
    this.selected = true;
    this.dom.classList.add("ProseMirror-selectednode");
    if (this.editor.isEditable) {
      this.frame.setAttribute("data-resize-handle", "");
      this.frame.setAttribute("aria-label", "Resize image");
      this.frame.classList.add("flow-float-resize");
    }
  }

  deselectNode() {
    this.selected = false;
    this.dom.classList.remove("ProseMirror-selectednode");
    this.frame.removeAttribute("data-resize-handle");
    this.frame.removeAttribute("aria-label");
    this.frame.classList.remove("flow-float-resize");
  }

  stopEvent() { return true; }
  ignoreMutation() { return true; }
}

/** The float image with the editor's node view (select, move, resize). */
export const EditorFloatImage = FloatImage.extend({
  addNodeView() {
    return (props) => new FloatImageView(props);
  },
});

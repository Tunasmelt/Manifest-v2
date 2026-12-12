import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, it } from "vitest";

it("the editor and DOM view accept the same document nodes while typing", () => {
  const web = createRequire(resolve("apps/web/package.json"));
  const pm = createRequire(web.resolve("@tiptap/pm/model"));
  const view = createRequire(pm.resolve("prosemirror-view"));
  const editorModel = pm("prosemirror-model");
  const viewModel = view("prosemirror-model");
  const schema = new editorModel.Schema({ nodes: { doc: { content: "text*" }, text: {} } });
  const parsed = editorModel.Fragment.from(schema.text("Typing stays intact."));
  const fragment = viewModel.Fragment.from(parsed);
  expect(fragment.textBetween(0, fragment.size)).toBe("Typing stays intact.");
});

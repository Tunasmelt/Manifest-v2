import { resolve } from "node:path";
import ts from "typescript";
import { location, workspaceSources } from "./source-files.mjs";

const problems = new Set();
const mockName = /^(?:MOCK(?:_|[A-Z])|mock(?:[A-Z_]|$)|fallback(?:Data|Records|Rows|Items))/;
const authOutcomes = new Set(["cancelled", "reset-requested"]);

function exposesOutcome(object) {
  const [first] = object.properties;
  if (object.properties.length === 1 && ts.isPropertyAssignment(first) && first.name.getText() === "status" &&
      ts.isStringLiteral(first.initializer) && authOutcomes.has(first.initializer.text)) return true;
  return object.properties.some(property => {
    if (!property.name || !["error", "errors"].includes(property.name.getText().replace(/['"]/g, ""))) return false;
    return !ts.isPropertyAssignment(property) ||
      ![ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(property.initializer.kind);
  });
}

function fallback(value) {
  if (!value) return false;
  if (ts.isAsExpression(value) || ts.isParenthesizedExpression(value) || ts.isSatisfiesExpression(value)) {
    return fallback(value.expression);
  }
  if (ts.isConditionalExpression(value)) return fallback(value.whenTrue) || fallback(value.whenFalse);
  if (ts.isArrayLiteralExpression(value)) return true;
  if (ts.isObjectLiteralExpression(value)) return !exposesOutcome(value);
  if (ts.isIdentifier(value)) return mockName.test(value.text);
  if (ts.isPropertyAccessExpression(value)) return mockName.test(value.name.text);
  if (ts.isCallExpression(value) && ts.isPropertyAccessExpression(value.expression) &&
    ["json", "resolve"].includes(value.expression.name.text)) return fallback(value.arguments[0]);
  return false;
}

function inspectCatch(file, body) {
  if (!ts.isBlock(body) && fallback(body)) problems.add(location(file, body) + " catch returns fallback data");
  function walk(node) {
    if (ts.isReturnStatement(node) && fallback(node.expression)) {
      problems.add(location(file, node) + " catch returns fallback data");
    }
    if (!ts.isFunctionLike(node)) ts.forEachChild(node, walk);
  }
  if (ts.isBlock(body)) walk(body);
}

for (const file of workspaceSources(resolve(process.argv[2] ?? ".")).values()) {
  function walk(node) {
    if (ts.isCatchClause(node)) inspectCatch(file, node.block);
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.text === "catch") {
      const callback = node.arguments[0];
      if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) inspectCatch(file, callback.body);
    }
    if (ts.isIdentifier(node) && /^(?:MOCK_[A-Z_]+|createMockClient|mockUser)$/.test(node.text)) {
      problems.add(location(file, node) + " mock data referenced by application code");
    }
    if (ts.isStringLiteralLike(node) && /(?:^|\/)mockData(?:\.[jt]sx?)?$/.test(node.text)) {
      problems.add(location(file, node) + " mock data referenced by application code");
    }
    ts.forEachChild(node, walk);
  }
  walk(file);
}

if (problems.size) {
  console.error([...problems].sort().join("\n"));
  process.exitCode = 1;
} else {
  console.log("Application fallback checks passed.");
}

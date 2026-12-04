// src/schemas/json-schema.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import t from "@babel/types";

import { field } from "./fields.js";
import { propertyName } from "./zod.js";

/**
 * Parse a plain JSON-Schema object literal into a field list.
 *
 *   const CreateUserSchema = {
 *     type: "object",
 *     properties: { name: { type: "string" }, age: { type: "number" } },
 *     required: ["name"],
 *   }
 *
 * Returns null when the literal is not a JSON Schema object.
 */
export function parseJsonSchemaLiteral(node) {
  if (!t.isObjectExpression(node)) return null;

  const props = objectProperty(node, "properties");
  if (!props || !t.isObjectExpression(props)) return null;

  const required = objectProperty(node, "required");
  const requiredNames = [];
  if (required && t.isArrayExpression(required)) {
    for (const element of required.elements) {
      if (t.isStringLiteral(element)) requiredNames.push(element.value);
    }
  }

  const fields = [];

  for (const prop of props.properties) {
    if (!t.isObjectProperty(prop)) continue;
    const name = propertyName(prop);
    if (!name) continue;

    const parsed = parseJsonSchemaNode(prop.value);
    fields.push(field(name, parsed.type, {
      required: requiredNames.length ? requiredNames.includes(name) : true,
      format: parsed.format,
      enum: parsed.enum,
      items: parsed.items,
      fields: parsed.fields,
    }));
  }

  return fields;
}

/**
 * Parse one JSON-Schema fragment.
 */
function parseJsonSchemaNode(node) {
  if (!t.isObjectExpression(node)) return { type: "unknown" };

  const typeNode = objectProperty(node, "type");
  const type = t.isStringLiteral(typeNode) ? typeNode.value : "unknown";

  const formatNode = objectProperty(node, "format");
  const format = t.isStringLiteral(formatNode) ? formatNode.value : null;

  const enumNode = objectProperty(node, "enum");
  let enumValues = null;
  if (enumNode && t.isArrayExpression(enumNode)) {
    enumValues = [];
    for (const element of enumNode.elements) {
      if (t.isStringLiteral(element)) enumValues.push(element.value);
      else if (t.isNumericLiteral(element)) enumValues.push(element.value);
      else if (t.isBooleanLiteral(element)) enumValues.push(element.value);
    }
  }

  let items = null;
  const itemsNode = objectProperty(node, "items");
  if (itemsNode) items = parseJsonSchemaNode(itemsNode);

  let fields = null;
  const propsNode = objectProperty(node, "properties");
  if (propsNode && t.isObjectExpression(propsNode)) {
    const requiredNode = objectProperty(node, "required");
    const requiredNames = [];
    if (requiredNode && t.isArrayExpression(requiredNode)) {
      for (const element of requiredNode.elements) {
        if (t.isStringLiteral(element)) requiredNames.push(element.value);
      }
    }
    fields = [];
    for (const prop of propsNode.properties) {
      if (!t.isObjectProperty(prop)) continue;
      const name = propertyName(prop);
      if (!name) continue;
      const parsed = parseJsonSchemaNode(prop.value);
      fields.push(field(name, parsed.type, {
        required: requiredNames.length ? requiredNames.includes(name) : true,
        format: parsed.format,
        enum: parsed.enum,
        items: parsed.items,
        fields: parsed.fields,
      }));
    }
  }

  return { type, format, enum: enumValues, items, fields };
}

/**
 * Value of a named property in an object literal.
 */
export function objectProperty(node, name) {
  if (!t.isObjectExpression(node)) return null;
  for (const prop of node.properties) {
    if (!t.isObjectProperty(prop)) continue;
    const key = propertyName(prop);
    if (key === name) return prop.value;
  }
  return null;
}

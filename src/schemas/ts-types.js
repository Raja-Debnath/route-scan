// src/schemas/ts-types.js
// Copyright (c) 2025 Raja Debnath (https://github.com/Raja-Debnath)
// MIT License

import t from "@babel/types";

import { field } from "./fields.js";
import { propertyName } from "./zod.js";

/**
 * Parse a TypeScript interface or type literal into a field list.
 *
 *   interface CreateUserDto { name: string; age?: number }
 *   type CreateUserDto = { name: string; age?: number }
 */
export function parseTsObject(node) {
  if (!t.isTSTypeLiteral(node)) return null;

  const fields = [];

  for (const member of node.members) {
    if (!t.isTSPropertySignature(member)) continue;
    if (!t.isIdentifier(member.key) && !t.isStringLiteral(member.key)) continue;

    const name = t.isIdentifier(member.key) ? member.key.name : member.key.value;
    const parsed = parseTsType(member.typeAnnotation?.typeAnnotation);

    fields.push(field(name, parsed.type ?? "unknown", {
      required: !member.optional,
      format: parsed.format ?? null,
      enum: parsed.enum ?? null,
      items: parsed.items ?? null,
      fields: parsed.fields ?? null,
    }));
  }

  return fields;
}

/**
 * Parse a TypeScript type annotation into a field descriptor.
 */
export function parseTsType(node) {
  if (!node) return { type: "unknown" };

  if (t.isTSTypeLiteral(node)) {
    return { type: "object", fields: parseTsObject(node) };
  }

  if (t.isTSArrayType(node)) {
    return { type: "array", items: parseTsType(node.elementType) };
  }

  // Type keywords
  if (t.isTSStringKeyword(node))  return { type: "string" };
  if (t.isTSNumberKeyword(node))  return { type: "number" };
  if (t.isTSBooleanKeyword(node)) return { type: "boolean" };
  if (t.isTSBigIntKeyword(node))  return { type: "number" };
  if (t.isTSObjectKeyword(node))  return { type: "object", fields: [] };
  if (t.isTSAnyKeyword(node) || t.isTSUnknownKeyword(node)) return { type: "unknown" };
  if (t.isTSNeverKeyword(node) || t.isTSVoidKeyword(node)) return { type: "unknown" };
  if (t.isTSNullKeyword(node)) return { type: "unknown" };

  if (t.isTSTypeReference(node)) {
    const name = node.typeName?.name;
    if (!name) return { type: "unknown" };

    switch (name) {
      case "string":  return { type: "string" };
      case "number":  return { type: "number" };
      case "boolean": return { type: "boolean" };
      case "bigint":  return { type: "number" };
      case "Date":    return { type: "string", format: "date-time" };
      case "any":
      case "unknown":
      case "object":
      case "Record":
      case "Map":
      case "Set":
        return { type: "unknown" };
      default:
        // A named type — resolved by the caller, treated as unknown here.
        return { type: "unknown", reference: name };
    }
  }

  if (t.isTSLiteralType(node)) {
    const literal = node.literal;
    if (t.isStringLiteral(literal)) return { type: "string", enum: [literal.value] };
    if (t.isNumericLiteral(literal)) return { type: "number", enum: [literal.value] };
    if (t.isBooleanLiteral(literal)) return { type: "boolean", enum: [literal.value] };
    return { type: "unknown" };
  }

  if (t.isTSUnionType(node)) {
    const parts = node.types.map(parseTsType);
    const concrete = parts.filter(p => p.type !== "unknown");
    if (concrete.length === 1) return concrete[0];
    return { type: "unknown" };
  }

  if (t.isTSIntersectionType(node)) {
    // Merge the members of both sides.
    const merged = [];
    for (const part of node.types) {
      const parsed = parseTsType(part);
      if (parsed.fields) merged.push(...parsed.fields);
    }
    return merged.length ? { type: "object", fields: merged } : { type: "unknown" };
  }

  return { type: "unknown" };
}

/**
 * Named type declarations in a file: interfaces and type aliases.
 *
 * @returns {Map<string, { kind: "interface" | "alias", node }>}
 */
export function collectTsTypes(ast) {
  const types = new Map();

  for (const statement of ast.program.body) {
    if (t.isTSInterfaceDeclaration(statement) && statement.id) {
      types.set(statement.id.name, { kind: "interface", node: statement });
      continue;
    }

    if (t.isTSTypeAliasDeclaration(statement) && statement.id) {
      types.set(statement.id.name, { kind: "alias", node: statement });
      continue;
    }
  }

  return types;
}

/**
 * Property key name, shared with the other readers.
 */
export { propertyName };

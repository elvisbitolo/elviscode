export function validateToolArguments(tool, args) {
  if (!tool || !tool.parameters || !args || typeof args !== "object" || Array.isArray(args)) {
    return "Tool arguments must be a JSON object.";
  }

  const schema = tool.parameters;
  const properties = schema.properties || {};

  if (schema.additionalProperties === false) {
    const unknown = Object.keys(args).find((key) => !Object.hasOwn(properties, key));
    if (unknown) return `Unknown argument: ${unknown}.`;
  }

  for (const key of schema.required || []) {
    if (args[key] === undefined || args[key] === null || args[key] === "") {
      return `Missing argument: ${key}.`;
    }
  }

  for (const [key, value] of Object.entries(args)) {
    const rule = properties[key];
    if (!rule) continue;

    if (rule.type === "string" && typeof value !== "string") {
      return `Argument "${key}" must be a string.`;
    }
    if (rule.type === "string" && rule.maxLength && value.length > rule.maxLength) {
      return `Argument "${key}" is too long.`;
    }
    if (rule.type === "number" && (typeof value !== "number" || !Number.isFinite(value))) {
      return `Argument "${key}" must be a finite number.`;
    }
    if (rule.type === "integer" && !Number.isSafeInteger(value)) {
      return `Argument "${key}" must be a safe integer.`;
    }
    if (rule.type === "boolean" && typeof value !== "boolean") {
      return `Argument "${key}" must be a boolean.`;
    }
    if (rule.enum && !rule.enum.includes(value)) {
      return `Argument "${key}" has an unsupported value.`;
    }
  }

  return null;
}

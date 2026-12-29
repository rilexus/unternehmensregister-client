// Lets Node.js load a project's TypeScript without a build. When an import has no file, it tries
// `.ts` in place of `.js`, then the path with `.ts` or `/index.ts` added.
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (error) {
    if (!/^(\.|file:)/.test(specifier)) throw error;
    const forms = [
      specifier.replace(/\.([cm]?)js(x?)$/, ".$1ts$2"),
      `${specifier}.ts`,
      `${specifier}/index.ts`,
    ];
    for (const form of forms) {
      if (form === specifier) continue;
      try {
        return await next(form, context);
      } catch {
        // Try the next form.
      }
    }
    throw error;
  }
}

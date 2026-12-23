/**
 * Windows can write the same folder as c: and C:. A build that sees both puts one package in twice, and
 * then one copy does not know the objects of the other. This gives every file one spelling, and stops
 * the build if a file is still in it twice.
 */
export const oneSpelling = () => ({
  name: 'one-spelling',
  enforce: 'pre' as const,
  async resolveId(
    this: { resolve(source: string, importer: string | undefined, options: object): Promise<{ id: string } | null> },
    source: string, importer: string | undefined, options: object,
  ) {
    const found = await this.resolve(source, importer, { ...options, skipSelf: true });
    return found && { ...found, id: found.id.replace(/^[a-z]:/, (drive) => drive.toUpperCase()) };
  },
  generateBundle(_: unknown, bundle: Record<string, { type: string; moduleIds?: string[] }>) {
    const files = new Set(Object.values(bundle).flatMap((part) => part.moduleIds ?? []));
    const seen = new Set<string>();
    for (const file of files) {
      const name = file.replaceAll('\\', '/').toLowerCase();
      if (seen.has(name)) throw new Error(`This file is in the build twice: ${file}`);
      seen.add(name);
    }
  },
});

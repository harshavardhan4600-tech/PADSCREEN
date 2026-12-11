export type FileCategory = 'gradle' | 'manifest' | 'service' | 'server' | 'ui' | 'overlay' | 'util' | 'docs';

export interface AndroidProjectFile {
  path: string;
  name: string;
  language: 'kotlin' | 'xml' | 'toml' | 'markdown';
  category: FileCategory;
  summary: string;
  highlights: string[];
  content: string;
}

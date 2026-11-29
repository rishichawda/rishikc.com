// @ts-check
import { defineEcConfig } from 'astro-expressive-code';
import { definePlugin } from '@expressive-code/core';
import { pluginCollapsibleSections } from '@expressive-code/plugin-collapsible-sections';

// Languages the frames plugin draws as a terminal window, which has its own title bar.
const TERMINAL_LANGUAGES = new Set(['bash', 'sh', 'shell', 'shellscript', 'shellsession', 'zsh', 'fish', 'console', 'powershell', 'ps', 'ps1', 'bat', 'batch', 'cmd']);
const PLAIN_LANGUAGES = new Set(['text', 'txt', 'plaintext', 'ansi']);

// A block without a file name still gets the editor look: the language stands in for the tab title.
const pluginLanguageTab = () =>
  definePlugin({
    name: 'Language as the editor tab title',
    hooks: {
      preprocessCode: ({ codeBlock }) => {
        const { props, language } = codeBlock;
        if (props.title !== undefined || props.frame === 'none' || !language) return;
        if (TERMINAL_LANGUAGES.has(language) || PLAIN_LANGUAGES.has(language)) return;
        props.title = language;
      },
    },
  });

// Code reads as an editor window on both site themes: always dark, syntax highlighted, with a tab bar on top.
export default defineEcConfig({
  themes: ['github-dark'],
  useDarkModeMediaQuery: false,
  plugins: [pluginCollapsibleSections(), pluginLanguageTab()],
  frames: {
    // Copy exactly what is displayed, including comment lines.
    removeCommentsWhenCopyingTerminalFrames: false,
  },
  styleOverrides: {
    borderRadius: '0px',
    borderWidth: '1px',
    borderColor: '#2A312D',
    codeBackground: '#101412',
    codeForeground: '#EDEFEC',
    codeFontFamily: 'var(--font-mono)',
    uiFontFamily: 'var(--font-mono)',
    frames: {
      frameBoxShadowCssValue: 'none',
      editorTabBarBackground: '#171D1A',
      editorTabBarBorderBottomColor: '#2A312D',
      editorActiveTabBackground: '#101412',
      editorActiveTabForeground: '#EDEFEC',
      editorActiveTabBorderColor: '#2A312D',
      editorActiveTabIndicatorTopColor: '#FF5A1F',
      editorActiveTabIndicatorBottomColor: 'transparent',
      editorTabBorderRadius: '0px',
      terminalTitlebarBackground: '#171D1A',
      terminalTitlebarForeground: '#A6AEA9',
      terminalBackground: '#101412',
      inlineButtonForeground: '#EDEFEC',
    },
  },
});

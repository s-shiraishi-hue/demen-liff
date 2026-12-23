// Shoelace の部品を読み込む（使う物だけ。置き場は vendor/shoelace）
import { setBasePath } from './vendor/shoelace/utilities/base-path.js';
import './vendor/shoelace/components/button/button.js';
import './vendor/shoelace/components/button-group/button-group.js';
import './vendor/shoelace/components/input/input.js';
import './vendor/shoelace/components/radio-group/radio-group.js';
import './vendor/shoelace/components/radio-button/radio-button.js';
import './vendor/shoelace/components/select/select.js';
import './vendor/shoelace/components/option/option.js';
import './vendor/shoelace/components/dialog/dialog.js';
import './vendor/shoelace/components/tooltip/tooltip.js';
setBasePath(new URL('./vendor/shoelace/', import.meta.url).href);
// 暗い画面のときは Shoelace も暗い色に
const syncTheme = () => document.documentElement.classList.toggle('sl-theme-dark', document.documentElement.dataset.theme === 'dark');
new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
syncTheme();

/** Blocking script for <head>: sets lang and text direction before the first paint. */
export const LOCALE_INIT_SCRIPT = `(function(){try{var r=localStorage.getItem('lz_locale');if(!r)return;var l=JSON.parse(r),d=document.documentElement;if(l&&l.code){d.lang=l.code;if(l.rtl){d.dataset.rtlText='';}else{delete d.dataset.rtlText;}}}catch(e){}})();`;

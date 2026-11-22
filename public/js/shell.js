/* Menu + theme toggle for the legal/error pages (same behaviour as the main page). */
const root=document.documentElement;
try{const t=localStorage.getItem('ss-theme');if(t)root.dataset.theme=t}catch(e){}
document.getElementById('theme').addEventListener('click',()=>{const dark=(root.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))==='dark';root.dataset.theme=dark?'light':'dark';try{localStorage.setItem('ss-theme',root.dataset.theme)}catch(e){}});
const menu=document.getElementById('menu'),snav=document.getElementById('snav');
menu.addEventListener('click',()=>{menu.setAttribute('aria-expanded',snav.classList.toggle('open'))});

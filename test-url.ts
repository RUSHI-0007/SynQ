const urlStr = "https://synq-ide.vercel.app/proxy/api/workspace/25a.../file?path=app%2Flayout.tsx";
const url = new URL(urlStr);
console.log(url.search);
console.log(url.searchParams.toString());

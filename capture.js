const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  
  // Set the viewport to match our desired image size roughly
  await page.setViewport({ width: 600, height: 800, deviceScaleFactor: 2 });
  
  // Load the HTML file we created earlier
  const htmlPath = 'file:///Users/rushi/.gemini/antigravity-ide/brain/a8f916a7-7c80-41da-bb87-8f74f4cdca1d/qr_code.html';
  await page.goto(htmlPath, { waitUntil: 'networkidle0' });
  
  // Wait a bit just to make sure any web fonts load (even though we're mostly using system fonts)
  await new Promise(r => setTimeout(r, 1000));
  
  // Take a screenshot of just the container to avoid extra whitespace
  const element = await page.$('.container');
  if (element) {
    await element.screenshot({ path: '/Users/rushi/Projects/Project CodeHub/hackathon-accelerator/new_399_qr.png' });
    console.log('Successfully captured screenshot of the container.');
  } else {
    await page.screenshot({ path: '/Users/rushi/Projects/Project CodeHub/hackathon-accelerator/new_399_qr.png' });
    console.log('Successfully captured full page screenshot.');
  }
  
  await browser.close();
})();

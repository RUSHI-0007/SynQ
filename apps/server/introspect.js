const daytona = require('@daytonaio/sdk');
const freestyle = require('freestyle-sandboxes');

function getAllProps(obj) {
  if (!obj) return [];
  let props = new Set();
  let curr = obj;
  while (curr && curr !== Object.prototype) {
    Object.getOwnPropertyNames(curr).forEach(p => props.add(p));
    curr = Object.getPrototypeOf(curr);
  }
  return Array.from(props);
}

console.log('Daytona props:', getAllProps(daytona.Daytona?.prototype));
console.log('Daytona export keys:', Object.keys(daytona));
console.log('Freestyle export keys:', Object.keys(freestyle));
if (freestyle.Sandbox) console.log('Freestyle Sandbox props:', getAllProps(freestyle.Sandbox.prototype));


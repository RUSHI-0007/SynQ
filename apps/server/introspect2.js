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

if (daytona.Sandbox) console.log('Daytona Sandbox props:', getAllProps(daytona.Sandbox.prototype));
if (daytona.Process) console.log('Daytona Process props:', getAllProps(daytona.Process.prototype));
if (daytona.FileSystem) console.log('Daytona FS props:', getAllProps(daytona.FileSystem.prototype));
if (freestyle.Vm) console.log('Freestyle Vm props:', getAllProps(freestyle.Vm.prototype));
if (freestyle.freestyle) console.log('Freestyle freestyle props:', getAllProps(freestyle.freestyle));

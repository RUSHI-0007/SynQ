import { Sandbox } from 'e2b';
async function test() {
  const sandbox = await Sandbox.create();
  console.log('ID:', sandbox.sandboxId);
  console.log('Host 3000:', sandbox.getHost(3000));
  await sandbox.kill();
}
test();

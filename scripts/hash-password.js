import bcrypt from 'bcryptjs';
import readline from 'node:readline';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const argPassword = process.argv[2];

async function generateHash(password) {
  if (!password || password.length < 12) {
    console.error('Error: Administrator password should be at least 12 characters long.');
    process.exit(1);
  }
  const salt = await bcrypt.genSalt(12);
  const hash = await bcrypt.hash(password, salt);
  console.log('\nGenerated ADMIN_PASSWORD_HASH (add this to your .env file):');
  console.log(`ADMIN_PASSWORD_HASH=${hash}\n`);
  process.exit(0);
}

if (argPassword) {
  rl.close();
  await generateHash(argPassword);
} else {
  rl.question('Enter administrator password (min 12 chars): ', async (answer) => {
    rl.close();
    await generateHash(answer.trim());
  });
}

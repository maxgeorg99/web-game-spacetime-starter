// Keep verification and publication on the same hosts and Butler channels.
// Use a fixed list even for manually supplied workflow inputs.
const [selection = 'all', image = 'macos-15'] = process.argv.slice(2);
if (!['macos-15', 'macos-26'].includes(image)) throw Error('Unsupported macOS runner');
const windowsLinux = [
  {
    os: 'windows-latest',
    channel: 'windows-x64',
    butler: 'windows-amd64',
    digest: '5902c488b86bb3518ca00bf4e706d7687f229e3f0f28653cd943348ea9ec8878',
  },
  {
    os: 'ubuntu-24.04',
    channel: 'linux-x64',
    butler: 'linux-amd64',
    digest: '2335971394ef6596f95ded0833e85ee28755e13761716ef4c91d6b11f69162f5',
  },
];
const macos = [
  {
    os: image,
    channel: 'osx-arm64',
    butler: 'darwin-arm64',
    digest: 'f1c460f08c02686b49f8da74344e5578ece9ea1a8bae1779445b5d98e0a794b3',
  },
  {
    os: image + '-intel',
    channel: 'osx-x64',
    butler: 'darwin-amd64',
    digest: 'a92947c9556c9bfb0cc9bdc3814f342b30e0ee7269efc418658894a916ca9584',
  },
];
const include = { all: [...windowsLinux, ...macos], 'windows-linux': windowsLinux, macos }[
  selection
];
if (!Array.isArray(include)) throw Error('Unsupported platform selection');
console.log(JSON.stringify({ include }));

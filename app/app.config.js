// Everything lives in app.json; this only adds what can't be committed to a public repo.
//
// Android push notifications need Firebase's google-services.json. It's stored with Expo as the
// secret file variable GOOGLE_SERVICES_JSON (production and preview), and EAS Build hands its path in
// here. Without it (OTA updates, the website, local runs) the app config is unchanged.
// To replace it: eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json
//   --visibility secret --environment production --environment preview --force
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
  },
});

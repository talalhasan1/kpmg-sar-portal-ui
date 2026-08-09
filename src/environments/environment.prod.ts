// src/environments/environment.prod.ts  (DEPLOYED)
export const environment = {
  production: true,
  apiBaseUrl: 'http://20.175.199.172/gateway',
  enableEntraAuth: true,
  msal: {
    clientId: 'cc03224f-e887-4a5f-9274-cbf365909c1c',
    authority: 'https://login.microsoftonline.com/66f356c4-eeb2-44d3-8735-c885d2d8a9b6',
    redirectUri: 'http://20.175.199.172/'
  },
  apiScopes: ['api://cc03224f-e887-4a5f-9274-cbf365909c1c/access_as_user']
};
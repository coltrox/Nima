# Nima: app

Aplicativo de celular do Nima, para tutores e ONGs.

## Tecnologias

- **React Native** e **Expo**
- **React Navigation**, para as telas
- **Styled Components**, para o visual
- **Expo Location** e **Expo Image Picker**, para o GPS e a câmera
- **Axios**, para falar com a API

## Como usar

Você precisa do Expo Go no celular.

```bash
npm install
npx expo start
```

Leia o QR code com o Expo Go. Sozinho, o app usa a API publicada na internet.

Para usar o back-end do seu computador, inicie com `npm run dev` na pasta principal, ou crie um arquivo `.env.local` nesta pasta com o IP do computador:

```env
EXPO_PUBLIC_API_URL=http://SEU_IP:3000/api
```

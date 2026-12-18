FROM node:20-alpine

WORKDIR /app

COPY package.json emulator.js ./

USER node

CMD ["node", "emulator.js"]
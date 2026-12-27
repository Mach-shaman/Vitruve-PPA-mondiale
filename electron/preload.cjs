'use strict';
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('vitruveDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
}));

import React, { createElement, useState, useEffect, useLayoutEffect, useContext, createContext, useMemo, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { startRegistration, startAuthentication, base64URLStringToBuffer } from '@simplewebauthn/browser';
import { BiometricAuth, AndroidBiometryStrength } from '@aparajita/capacitor-biometric-auth';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import {
  Lock, Unlock, Shield, Key, CreditCard, LayoutDashboard, Settings, Plus,
  Search, Eye, EyeOff, Copy, Trash, Edit, Check, Star, AlertTriangle,
  Clock, Globe, Menu, X, ChevronRight, ChevronDown, RefreshCw, Palette, Sparkles, Loader2,
  Fingerprint, Folder, FolderPlus, ArrowLeft, Upload, FileText, ArrowLeftRight, Ellipsis, ExternalLink,
  ShieldCheck, LayoutGrid, List, Image as ImageIcon } from 'lucide-react';
import { CATEGORY_BRANDS, CATEGORY_OBJECTS, cleanCategoryIcon, getCategoryIconKey, isBrandIcon, suggestCategoryIcon } from './categoryIcons';
import { getBrandKey, getFixedBrand, getIconHost, isChosenIcon, readIconFile } from './entryIcon';
import { useNativeAutofill } from './nativeAutofill';
import { mergeRecords, mergeVault, sameData } from './vaultMerge';
import vaultLock from './assets/vault-lock.webp';
import iconHome from './assets/categories/house.webp';
import iconCard from './assets/categories/credit-card.webp';
import iconShield from './assets/categories/shield-check.webp';
import iconKey from './assets/icons/key.webp';
import iconWand from './assets/icons/wand.webp';
import iconGear from './assets/icons/gear.webp';
import iconLock from './assets/icons/lock.webp';
import iconSearch from './assets/icons/search.webp';

// ==========================================
// CONFIGURAÇÃO DA API (Backend Unraid)
// ==========================================
// Alterar 'localhost' para o IP do seu Unraid quando compilar (ex: 192.168.1.100)
const isNativeApp = Capacitor.getPlatform() !== 'web';
const API_URL = import.meta.env.VITE_API_URL || (isNativeApp ? 'https://passvault.barrosoportal.com/api' : 'http://localhost:3001/api');
const PREVIEW_MODE = import.meta.env.VITE_PREVIEW_MODE === 'true';
const IS_ANDROID_NATIVE = Capacitor.getPlatform() === 'android';
const VAULT_KDF_ITERATIONS = 250000;
const MIN_MASTER_LENGTH = 12; // Only for new master passwords; existing ones keep working.
const PASSKEY_STORAGE_KEYS = {
  hasPasskeys: 'pv_has_passkeys',
  credentials: 'pv_passkey_credentials',
};
const ANDROID_BIOMETRIC_STORAGE_KEY = 'pv_android_biometric_vault';
const ANDROID_BIOMETRIC_ENABLED_KEY = 'pv_android_biometric_enabled';
const LAST_AUTH_IDENTIFIER_KEY = 'pv_last_auth_identifier';
const PASSWORDS_PENDING_CATEGORY_KEY = 'pv_passwords_pending_category';
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

// ==========================================
// 1. CONSTANTS, THEMES & TRANSLATIONS
// ==========================================

const THEMES = {
  passvault: { name: 'PassVault', vars: { '--bg': '#14242c', '--surface': '#1f343e', '--surface-hover': '#2c4551', '--primary': '#fb7833', '--primary-hover': '#ff8f52', '--on-primary': '#22130a', '--hero-from': '#ff9d3b', '--hero-to': '#ea5a17', '--text': '#f4f8f9', '--text-muted': '#afc1c9', '--border': '#36505c', '--danger': '#ff9c94' } },
  dark: { name: 'Dark Minimal', vars: { '--bg': '#121212', '--surface': '#1e1e1e', '--surface-hover': '#2a2a2a', '--primary': '#3b82f6', '--primary-hover': '#2563eb', '--text': '#f8fafc', '--text-muted': '#94a3b8', '--border': '#334155', '--danger': '#ef4444' } },
  light: { name: 'Light Clean', vars: { '--bg': '#f8fafc', '--surface': '#ffffff', '--surface-hover': '#f1f5f9', '--primary': '#2563eb', '--primary-hover': '#1d4ed8', '--text': '#0f172a', '--text-muted': '#64748b', '--border': '#e2e8f0', '--danger': '#ef4444' } },
  midnight: { name: 'Midnight Blue', vars: { '--bg': '#020617', '--surface': '#0f172a', '--surface-hover': '#1e293b', '--primary': '#0ea5e9', '--primary-hover': '#0284c7', '--text': '#f0f9ff', '--text-muted': '#94a3b8', '--border': '#1e293b', '--danger': '#f43f5e' } },
  emerald: { name: 'Emerald Secure', vars: { '--bg': '#022c22', '--surface': '#064e3b', '--surface-hover': '#065f46', '--primary': '#10b981', '--primary-hover': '#059669', '--text': '#ecfdf5', '--text-muted': '#a7f3d0', '--border': '#065f46', '--danger': '#ef4444' } },
  sunset: { name: 'Sunset Orange', vars: { '--bg': '#2a1a14', '--surface': '#3d251d', '--surface-hover': '#4f3025', '--primary': '#f97316', '--primary-hover': '#ea580c', '--text': '#fff7ed', '--text-muted': '#fdba74', '--border': '#4f3025', '--danger': '#ef4444' } },
  royal: { name: 'Royal Purple', vars: { '--bg': '#170a2c', '--surface': '#2e1065', '--surface-hover': '#3b0764', '--primary': '#a855f7', '--primary-hover': '#9333ea', '--text': '#faf5ff', '--text-muted': '#d8b4fe', '--border': '#4c1d95', '--danger': '#ef4444' } },
  rose: { name: 'Rose Modern', vars: { '--bg': '#2e1021', '--surface': '#4c0519', '--surface-hover': '#881337', '--primary': '#f43f5e', '--primary-hover': '#e11d48', '--text': '#fff1f2', '--text-muted': '#fecdd3', '--border': '#881337', '--danger': '#ef4444' } },
  cyber: { name: 'Cyber Neon', vars: { '--bg': '#000000', '--surface': '#09090b', '--surface-hover': '#18181b', '--primary': '#22c55e', '--primary-hover': '#16a34a', '--text': '#ffffff', '--text-muted': '#a1a1aa', '--border': '#27272a', '--danger': '#e11d48' } },
  forest: { name: 'Forest Calm', vars: { '--bg': '#1c241c', '--surface': '#283628', '--surface-hover': '#334733', '--primary': '#4ade80', '--primary-hover': '#22c55e', '--text': '#f0fdf4', '--text-muted': '#bbf7d0', '--border': '#334733', '--danger': '#ef4444' } },
  steel: { name: 'Steel Gray', vars: { '--bg': '#0f172a', '--surface': '#1e293b', '--surface-hover': '#334155', '--primary': '#cbd5e1', '--primary-hover': '#94a3b8', '--text': '#f8fafc', '--text-muted': '#94a3b8', '--border': '#334155', '--danger': '#ef4444' } },
  ocean: { name: 'Deep Ocean', vars: { '--bg': '#082f49', '--surface': '#0c4a6e', '--surface-hover': '#075985', '--primary': '#38bdf8', '--primary-hover': '#0ea5e9', '--text': '#f0f9ff', '--text-muted': '#bae6fd', '--border': '#075985', '--danger': '#ef4444' } },
  lavender: { name: 'Soft Lavender', vars: { '--bg': '#faf5ff', '--surface': '#ffffff', '--surface-hover': '#f3e8ff', '--primary': '#a855f7', '--primary-hover': '#9333ea', '--text': '#4c1d95', '--text-muted': '#7e22ce', '--border': '#e9d5ff', '--danger': '#ef4444' } },
  coffee: { name: 'Warm Coffee', vars: { '--bg': '#272320', '--surface': '#3b322c', '--surface-hover': '#4f443c', '--primary': '#d4a373', '--primary-hover': '#e9b485', '--text': '#fefae0', '--text-muted': '#faedcd', '--border': '#4f443c', '--danger': '#e07a5f' } },
  hacker: { name: 'Terminal Green', vars: { '--bg': '#000000', '--surface': '#0a0a0a', '--surface-hover': '#111111', '--primary': '#00ff00', '--primary-hover': '#00cc00', '--text': '#00ff00', '--text-muted': '#008800', '--border': '#003300', '--danger': '#ff0000' } },
  solarized: { name: 'Solarized', vars: { '--bg': '#fdf6e3', '--surface': '#eee8d5', '--surface-hover': '#e4ddcc', '--primary': '#268bd2', '--primary-hover': '#2aa198', '--text': '#657b83', '--text-muted': '#93a1a1', '--border': '#ccc2a3', '--danger': '#dc322f' } },
  dracula: { name: 'Dracula', vars: { '--bg': '#282a36', '--surface': '#44475a', '--surface-hover': '#6272a4', '--primary': '#bd93f9', '--primary-hover': '#ff79c6', '--text': '#f8f8f2', '--text-muted': '#bd93f9', '--border': '#6272a4', '--danger': '#ff5555' } },
  monokai: { name: 'Monokai', vars: { '--bg': '#272822', '--surface': '#3e3d32', '--surface-hover': '#49483e', '--primary': '#a6e22e', '--primary-hover': '#f92672', '--text': '#f8f8f2', '--text-muted': '#75715e', '--border': '#49483e', '--danger': '#f92672' } },
  nord: { name: 'Nord Frost', vars: { '--bg': '#2e3440', '--surface': '#3b4252', '--surface-hover': '#434c5e', '--primary': '#88c0d0', '--primary-hover': '#81a1c1', '--text': '#eceff4', '--text-muted': '#d8dee9', '--border': '#4c566a', '--danger': '#bf616a' } },
  cherry: { name: 'Cherry Blossom', vars: { '--bg': '#fff0f5', '--surface': '#ffe4e1', '--surface-hover': '#ffb6c1', '--primary': '#ff69b4', '--primary-hover': '#ff1493', '--text': '#8b0a50', '--text-muted': '#db7093', '--border': '#ffb6c1', '--danger': '#dc143c' } },
  gold: { name: 'Luxury Gold', vars: { '--bg': '#000000', '--surface': '#111111', '--surface-hover': '#222222', '--primary': '#d4af37', '--primary-hover': '#b8860b', '--text': '#ffffff', '--text-muted': '#c0c0c0', '--border': '#333333', '--danger': '#ff0000' } },
};

const TRANSLATIONS = {
  pt: {
    welcome: 'Bem-vindo ao PassVault',
    signIn: 'Entrar',
    signUp: 'Criar conta',
    welcomeBack: 'Olá de novo',
    signInTitle: 'Entrar no cofre',
    createTitle: 'Cria o teu cofre',
    createWarning: 'Guarda bem esta palavra-passe. Só tu a conheces e ninguém a consegue recuperar.',
    verifyTitle: 'Confirma o teu email',
    verifyCode: 'Código de 6 dígitos',
    verifyConfirm: 'Confirmar email',
    verifyResend: 'Reenviar código',
    verifyChangeEmail: 'Corrigir email',
    switchAccount: 'Trocar',
    orPassword: 'ou com a palavra-passe',
    opening: 'A abrir o cofre...',
    creating: 'A criar o cofre...',
    connecting: 'A ligar ao servidor...',
    confirming: 'A confirmar...',
    resending: 'A reenviar...',
    passwordsMatch: 'As palavras-passe coincidem',
    passwordTooShort: 'A palavra-passe precisa de pelo menos 12 caracteres.',
    offline: 'Sem ligação ao servidor. Confirma a tua rede e tenta de novo.',
    accountIdentifier: 'Email',
    accountIdentifierPlaceholder: 'Insira o seu e-mail',
    createMasterDesc: 'Crie uma palavra-passe mestra forte para proteger o seu cofre. Não a perca, não poderá ser recuperada.',
    unlockDesc: 'Insira a sua palavra-passe mestra para aceder ao cofre remoto.',
    masterPassword: 'Palavra-passe Mestra',
    masterPasswordPlaceholder: 'Insira a sua palavra-passe',
    confirmMasterPassword: 'Confirmar Palavra-passe Mestra',
    createVault: 'Criar cofre',
    unlockVault: 'Abrir cofre',
    passwordsMismatch: 'As palavras-passe não coincidem.',
    invalidPassword: 'Palavra-passe incorreta ou cofre não encontrado.',
    dashboard: 'Início',
    recentlyUsed: 'Usadas recentemente',
    show: 'Mostrar',
    hide: 'Ocultar',
    vaultTitle: 'O teu cofre',
    vaultOf: 'de',
    strongPasswords: 'passwords fortes',
    vaultAllGood: 'Está tudo em ordem',
    vaultReview: 'Rever',
    vaultEmpty: 'Ainda não tens passwords guardadas',
    reviewTitle: 'Passwords a rever',
    reviewRepeated: 'Repetidas em mais do que um sítio',
    reviewWeak: 'Fracas',
    reviewMedium: 'Podiam ser mais fortes',
    passwords: 'Passwords',
    cards: 'Cartões',
    generator: 'Gerador',
    settings: 'Definições',
    search: 'Pesquisar...',
    searchVault: 'Pesquisar no cofre',
    totalPasswords: 'Total de Passwords',
    totalCards: 'Total de Cartões',
    favorites: 'Favoritos',
    quickActions: 'Ações Rápidas',
    addPassword: 'Nova password',
    addCard: 'Novo cartão',
    vaultOverview: 'Visão do Cofre',
    passwordsSubtitle: 'Uma biblioteca de credenciais com leitura rápida, filtros claros e acesso imediato.',
    protectedEntries: 'Entradas protegidas',
    categoriesLabel: 'Categorias',
    folders: 'Pastas',
    foldersSubtitle: 'Escolhe uma pasta para veres as credenciais guardadas lá dentro.',
    backToFolders: 'Voltar às pastas',
    serviceName: 'Nome do Serviço / App',
    url: 'Website / URL',
    username: 'Nome de Utilizador / Email',
    password: 'Palavra-passe',
    notes: 'Notas (Opcional)',
    category: 'Categoria',
    save: 'Guardar',
    cancel: 'Cancelar',
    delete: 'Apagar',
    edit: 'Editar',
    copy: 'Copiar',
    copied: 'Copiado!',
    generate: 'Gerar',
    genLength: 'Tamanho',
    genCharacters: 'caracteres',
    genTypes: 'Que caracteres usar',
    genUpper: 'Maiúsculas',
    genLower: 'Minúsculas',
    genNumbers: 'Números',
    genSymbols: 'Símbolos',
    genSave: 'Guardar como nova password',
    genPhrase: 'Frase fácil de memorizar',
    genPhraseTheme: 'Tema, ex.: viagens',
    genPhraseCreate: 'Criar',
    genKeepOne: 'Tem de ficar pelo menos um tipo de caracteres.',
    genPhraseLocal: 'IA indisponível. A frase foi criada neste dispositivo.',
    genLess: 'Menos um',
    genMore: 'Mais um',
    cardNumber: 'Número do Cartão',
    cardHolder: 'Nome do Titular',
    expiry: 'Validade (MM/AA)',
    cvv: 'CVV',
    cardLabel: 'Nome do cartão',
    expiryShort: 'Validade',
    cardSecurity: 'Validade e segurança',
    cardColor: 'Cor do cartão',
    cardFlipHint: 'Toca no cartão para ver o CVV',
    cardsEmpty: 'Ainda não tens cartões guardados',
    pin: 'PIN / Código Secreto',
    theme: 'Tema',
    language: 'Idioma',
    timeout: 'Bloqueio Automático (Minutos)',
    never: 'Nunca',
    logout: 'Bloquear agora',
    setAppearance: 'Aparência',
    setSecurity: 'Segurança',
    setData: 'Os teus dados',
    setAutoLock: 'Bloqueio automático',
    setAutoLockHint: 'Fecha o cofre ao fim deste tempo sem uso.',
    setMasterHint: 'Muda a palavra-passe que abre o cofre',
    setBioOn: 'Ligada',
    setBioOff: 'Desligada',
    setBioHint: 'Abre o cofre com a impressão digital ou o rosto.',
    setFill: 'Preencher noutras apps',
    setFillHint: 'Preenche o utilizador e a password nas apps e nos sites, depois da impressão digital.',
    setFillChoose: 'Falta escolher o PassVault nas definições do Android. Se já lá estiver marcado, marca outro e volta a marcar o PassVault.',
    setFillChrome: 'No Chrome falta mais um passo: Definições, Serviços de preenchimento automático, Preencher com outro serviço.',
    setFillOn: 'Ligado',
    setFillOff: 'Desligado',
    setFillTurnOn: 'Ligar',
    setFillPick: 'Escolher PassVault',
    setFillTurnOff: 'Desligar',
    setFillNeedsLock: 'Protege primeiro o telemóvel com PIN, padrão ou impressão digital.',
    setFillError: 'Não foi possível mudar o preenchimento. Tenta outra vez.',
    setBioAdd: 'Adicionar este dispositivo',
    setBackupHint: 'Guardar ou restaurar um ficheiro encriptado',
    setBackupWarn: 'Guarda esta password. Sem ela não consegues abrir o backup.',
    setImportHint: 'Trazer as passwords de um ficheiro CSV',
    setTrashEmpty: 'Vazio',
    setTrashDays: 'Dias até sair do lixo:',
    setTrashToday: 'Sai do lixo hoje',
    setOneItem: 'item',
    setOneCard: 'cartão',
    setOnePassword: 'password',
    changeMasterPassword: 'Alterar palavra-passe mestra',
    currentMasterPassword: 'Palavra-passe mestra atual',
    newMasterPassword: 'Nova palavra-passe mestra',
    confirmNewMasterPassword: 'Confirmar nova palavra-passe',
    updateMasterPassword: 'Atualizar palavra-passe',
    masterPasswordUpdated: 'Palavra-passe mestra actualizada.',
    weak: 'Fraca',
    medium: 'Média',
    strong: 'Forte',
    noData: 'Nenhum registo encontrado.',
    confirmDelete: 'Tem a certeza que deseja apagar este registo?',
    deletePasswordTitle: 'Apagar password?',
    deletePasswordHint: 'Vai para o caixote do lixo. Podes recuperá-la nas Definições durante 30 dias.',
    deletePasswordsTitle: 'Apagar {n} passwords?',
    deletePasswordsHint: 'Vão para o caixote do lixo. Podes recuperá-las nas Definições durante 30 dias.',
    deleteMore: 'e mais {n}',
    listSelect: 'Selecionar',
    listSelectAll: 'Selecionar todas',
    listSelectNone: 'Limpar seleção',
    listSelectedMany: '{n} selecionadas',
    listSelectedOne: '1 selecionada',
    listPick: 'Escolhe uma password para veres o detalhe.',
    listAll: 'Todas',
    listFavorites: 'Favoritas',
    listEmpty: 'Ainda não tens passwords.',
    listNoFavorites: 'Marca uma password com a estrela para a veres aqui.',
    listSearchAll: 'Procurar em todas',
    listCategoryEmpty: 'Sem passwords',
    listOptionsFor: 'Opções de',
    listDedupe: 'Retirar duplicados',
    listView: 'Ver',
    newCategory: 'Nova categoria',
    editCategory: 'Editar categoria',
    categoryName: 'Nome da Categoria',
    categoryIcon: 'Ícone',
    categoryIconAuto: 'Segue o nome da categoria',
    entryIconAuto: 'Segue o site',
    entryIconChoose: 'Escolher imagem',
    entryIconChange: 'Trocar',
    entryIconReset: 'Voltar ao ícone automático',
    entryIconError: 'Não foi possível ler essa imagem.',
    categoryIconChosen: 'Escolhido por ti',
    categoryIconReset: 'Automático',
    categoryIconObjects: 'Objetos',
    categoryIconBrands: 'Marcas',
    all: 'Todos',
    items: 'itens',
    smartFill: 'Autopreencher (IA)',
    smartFillShort: 'Sugerir',
    generateShort: 'Gerar',
    generating: 'A gerar...',
    loginWithBiometrics: 'Entrar com biometria',
    registerBiometrics: 'Ativar biometria',
    disableBiometrics: 'Desligar',
    biometricsSection: 'Biometria',
    biometricAlreadyRegistered: 'Já existe uma passkey neste dispositivo.',
    biometricAlreadyRegisteredHint: 'Desliga a biometria existente antes de criar outra.',
    backupSection: 'Backup e Restauro',
    backupDescription: 'Exporta um backup encriptado no browser e restaura-o sem expor dados ao servidor.',
    backupPassword: 'Password do backup',
    backupPasswordPlaceholder: 'Usa uma password forte',
    exportBackup: 'Exportar backup encriptado',
    restoreBackup: 'Restaurar backup',
    trashSection: 'Caixote do lixo',
    trashDescription: 'Os itens apagados podem ser restaurados ou removidos definitivamente. Os itens com mais de 30 dias são limpos automaticamente.',
    trashRestore: 'Restaurar',
    trashDeleteForever: 'Apagar definitivamente',
    trashEmpty: 'Esvaziar lixo',
    trashEmptyState: 'O caixote do lixo está vazio.',
    trashEmptyConfirm: 'Queres esvaziar todo o caixote do lixo?',
    trashDeleteConfirm: 'Queres apagar definitivamente este item?',
    trashRestored: 'Item restaurado.',
    trashDeletedForever: 'Item apagado definitivamente.',
    trashEmptied: 'Caixote do lixo esvaziado.',
    trashRestoreFailed: 'Não foi possível restaurar o item.',
    trashDeleteFailed: 'Não foi possível apagar o item.',
    trashEmptyFailed: 'Não foi possível esvaziar o caixote do lixo.',
    bitwardenImportSection: 'Importar do Chrome ou Bitwarden',
    importPanelTitle: 'Importar passwords',
    bitwardenImportDescription: 'Importa ficheiros CSV do Chrome ou do Bitwarden para a categoria Other. Podes rever duplicados antes de gravar.',
    bitwardenImportSelect: 'Selecionar ficheiro CSV',
    bitwardenImportSelected: 'CSV selecionado',
    bitwardenImportHint: 'Os itens importados entram em Other. Os duplicados podem ser ignorados ou substituídos antes de gravar.',
    bitwardenImportReview: 'Revisão da importação',
    bitwardenImportSummary: 'Resumo da importação',
    bitwardenImportFile: 'Ficheiro',
    bitwardenImportTotal: 'Total',
    bitwardenImportNew: 'Novos',
    bitwardenImportDuplicates: 'Duplicados',
    bitwardenImportIgnored: 'Ignorados',
    bitwardenImportReplace: 'Substituir',
    bitwardenImportIgnore: 'Ignorar',
    bitwardenImportToOther: 'Importar para Other',
    bitwardenImportClear: 'Limpar importação',
    bitwardenImportNoFile: 'Seleciona um CSV exportado do Chrome ou do Bitwarden para continuar.',
    removeOtherDuplicates: 'Eliminar duplicados em Other',
    removeOtherDuplicatesHint: 'Remove itens repetidos dentro da pasta Other.',
    removeOtherDuplicatesDone: 'Duplicados em Other removidos.',
    removeOtherDuplicatesNone: 'Não encontrei duplicados em Other.',
    removeOtherDuplicatesConfirm: 'Eliminar entradas duplicadas dentro de Other?',
  },
  en: {
    welcome: 'Welcome to PassVault',
    signIn: 'Sign In',
    signUp: 'Create account',
    welcomeBack: 'Welcome back',
    signInTitle: 'Sign in to your vault',
    createTitle: 'Create your vault',
    createWarning: 'Keep this password safe. Only you know it and nobody can recover it.',
    verifyTitle: 'Confirm your email',
    verifyCode: '6-digit code',
    verifyConfirm: 'Confirm email',
    verifyResend: 'Resend code',
    verifyChangeEmail: 'Change email',
    switchAccount: 'Switch',
    orPassword: 'or with your password',
    opening: 'Opening the vault...',
    creating: 'Creating the vault...',
    connecting: 'Connecting to the server...',
    confirming: 'Confirming...',
    resending: 'Resending...',
    passwordsMatch: 'The passwords match',
    passwordTooShort: 'The password needs at least 12 characters.',
    offline: 'Cannot reach the server. Check your network and try again.',
    accountIdentifier: 'Email',
    accountIdentifierPlaceholder: 'Enter your email',
    createMasterDesc: 'Create a strong master password to secure your vault. Do not lose it, it cannot be recovered.',
    unlockDesc: 'Enter your master password to access your remote vault.',
    masterPassword: 'Master Password',
    masterPasswordPlaceholder: 'Enter your password',
    confirmMasterPassword: 'Confirm Master Password',
    createVault: 'Create vault',
    unlockVault: 'Open vault',
    passwordsMismatch: 'Passwords do not match.',
    invalidPassword: 'Invalid password or server error.',
    dashboard: 'Home',
    recentlyUsed: 'Recently used',
    show: 'Show',
    hide: 'Hide',
    vaultTitle: 'Your vault',
    vaultOf: 'of',
    strongPasswords: 'strong passwords',
    vaultAllGood: 'Everything looks good',
    vaultReview: 'Review',
    vaultEmpty: 'You have no saved passwords yet',
    reviewTitle: 'Passwords to review',
    reviewRepeated: 'Used in more than one place',
    reviewWeak: 'Weak',
    reviewMedium: 'Could be stronger',
    passwords: 'Passwords',
    cards: 'Cards',
    generator: 'Generator',
    settings: 'Settings',
    search: 'Search...',
    searchVault: 'Search your vault',
    totalPasswords: 'Total Passwords',
    totalCards: 'Total Cards',
    favorites: 'Favorites',
    quickActions: 'Quick Actions',
    addPassword: 'New password',
    addCard: 'New card',
    vaultOverview: 'Vault Overview',
    passwordsSubtitle: 'A credential library with quick scanning, clean filters, and immediate access.',
    protectedEntries: 'Protected entries',
    categoriesLabel: 'Categories',
    folders: 'Folders',
    foldersSubtitle: 'Choose a folder to view the credentials stored inside it.',
    backToFolders: 'Back to folders',
    serviceName: 'Service / App Name',
    url: 'Website / URL',
    username: 'Username / Email',
    password: 'Password',
    notes: 'Notes (Optional)',
    category: 'Category',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    copy: 'Copy',
    copied: 'Copied!',
    generate: 'Generate',
    genLength: 'Length',
    genCharacters: 'characters',
    genTypes: 'Characters to use',
    genUpper: 'Uppercase',
    genLower: 'Lowercase',
    genNumbers: 'Numbers',
    genSymbols: 'Symbols',
    genSave: 'Save as a new password',
    genPhrase: 'Phrase that is easy to remember',
    genPhraseTheme: 'Theme, e.g. travel',
    genPhraseCreate: 'Create',
    genKeepOne: 'At least one type of character has to stay on.',
    genPhraseLocal: 'AI unavailable. The phrase was created on this device.',
    genLess: 'One less',
    genMore: 'One more',
    cardNumber: 'Card Number',
    cardHolder: 'Cardholder Name',
    expiry: 'Expiry (MM/YY)',
    cvv: 'CVV',
    cardLabel: 'Card name',
    expiryShort: 'Expiry',
    cardSecurity: 'Expiry and security',
    cardColor: 'Card colour',
    cardFlipHint: 'Tap the card to see the CVV',
    cardsEmpty: 'You have no cards saved yet',
    pin: 'PIN / Secret Code',
    theme: 'Visual Theme',
    language: 'Language',
    timeout: 'Auto-lock Timeout (Minutes)',
    never: 'Never',
    logout: 'Lock Now',
    setAppearance: 'Appearance',
    setSecurity: 'Security',
    setData: 'Your data',
    setAutoLock: 'Auto-lock',
    setAutoLockHint: 'Closes the vault after this long without use.',
    setMasterHint: 'Change the password that opens the vault',
    setBioOn: 'On',
    setBioOff: 'Off',
    setBioHint: 'Open the vault with your fingerprint or face.',
    setFill: 'Fill in other apps',
    setFillHint: 'Fills the username and password in apps and sites, after your fingerprint.',
    setFillChoose: "PassVault still has to be chosen in Android's settings. If it is already marked there, mark another one and then PassVault again.",
    setFillChrome: 'Chrome needs one more step: Settings, Autofill services, Autofill using another service.',
    setFillOn: 'On',
    setFillOff: 'Off',
    setFillTurnOn: 'Turn on',
    setFillPick: 'Choose PassVault',
    setFillTurnOff: 'Turn off',
    setFillNeedsLock: 'First protect the phone with a PIN, pattern or fingerprint.',
    setFillError: 'Filling could not be changed. Try again.',
    setBioAdd: 'Add this device',
    setBackupHint: 'Save or restore an encrypted file',
    setBackupWarn: 'Keep this password. Without it you cannot open the backup.',
    setImportHint: 'Bring in passwords from a CSV file',
    setTrashEmpty: 'Empty',
    setTrashDays: 'Days until removal:',
    setTrashToday: 'Removed today',
    setOneItem: 'item',
    setOneCard: 'card',
    setOnePassword: 'password',
    changeMasterPassword: 'Change Master Password',
    currentMasterPassword: 'Current Master Password',
    newMasterPassword: 'New Master Password',
    confirmNewMasterPassword: 'Confirm New Password',
    updateMasterPassword: 'Update Password',
    masterPasswordUpdated: 'Master password updated.',
    weak: 'Weak',
    medium: 'Medium',
    strong: 'Strong',
    noData: 'No records found.',
    confirmDelete: 'Are you sure you want to delete this record?',
    deletePasswordTitle: 'Delete password?',
    deletePasswordHint: 'It goes to the trash. You can restore it from Settings for 30 days.',
    deletePasswordsTitle: 'Delete {n} passwords?',
    deletePasswordsHint: 'They go to the trash. You can restore them from Settings for 30 days.',
    deleteMore: 'and {n} more',
    listSelect: 'Select',
    listSelectAll: 'Select all',
    listSelectNone: 'Clear selection',
    listSelectedMany: '{n} selected',
    listSelectedOne: '1 selected',
    listPick: 'Pick a password to see its details.',
    listAll: 'All',
    listFavorites: 'Favourites',
    listEmpty: 'You have no passwords yet.',
    listNoFavorites: 'Star a password to see it here.',
    listSearchAll: 'Search in all',
    listCategoryEmpty: 'No passwords',
    listOptionsFor: 'Options for',
    listDedupe: 'Remove duplicates',
    listView: 'View',
    newCategory: 'New Category',
    editCategory: 'Edit Category',
    categoryName: 'Category Name',
    categoryIcon: 'Icon',
    categoryIconAuto: 'Follows the category name',
    entryIconAuto: 'Follows the site',
    entryIconChoose: 'Choose image',
    entryIconChange: 'Change',
    entryIconReset: 'Back to the automatic icon',
    entryIconError: 'That image could not be read.',
    categoryIconChosen: 'Chosen by you',
    categoryIconReset: 'Automatic',
    categoryIconObjects: 'Objects',
    categoryIconBrands: 'Brands',
    all: 'All',
    items: 'items',
    smartFill: 'Smart Fill (AI)',
    smartFillShort: 'Suggest',
    generateShort: 'Generate',
    generating: 'Generating...',
    loginWithBiometrics: 'Sign in with Biometrics',
    registerBiometrics: 'Register Biometrics',
    disableBiometrics: 'Disable Biometrics',
    biometricsSection: 'Biometrics / Passkeys',
    biometricAlreadyRegistered: 'A passkey is already registered on this device.',
    biometricAlreadyRegisteredHint: 'Disable the existing biometrics before creating another one.',
    backupSection: 'Backup & Restore',
    backupDescription: 'Export an encrypted backup in the browser and restore it without exposing data to the server.',
    backupPassword: 'Backup password',
    backupPasswordPlaceholder: 'Use a strong password',
    exportBackup: 'Export encrypted backup',
    restoreBackup: 'Restore backup',
    trashSection: 'Trash',
    trashDescription: 'Deleted items can be restored or removed permanently. Items older than 30 days are cleaned automatically.',
    trashRestore: 'Restore',
    trashDeleteForever: 'Delete forever',
    trashEmpty: 'Empty trash',
    trashEmptyState: 'Trash is empty.',
    trashEmptyConfirm: 'Do you want to empty the trash?',
    trashDeleteConfirm: 'Do you want to delete this item forever?',
    trashRestored: 'Item restored.',
    trashDeletedForever: 'Item deleted forever.',
    trashEmptied: 'Trash emptied.',
    trashRestoreFailed: 'Could not restore the item.',
    trashDeleteFailed: 'Could not delete the item.',
    trashEmptyFailed: 'Could not empty the trash.',
    bitwardenImportSection: 'Import from Chrome or Bitwarden',
    importPanelTitle: 'Import passwords',
    bitwardenImportDescription: 'Import Chrome or Bitwarden CSV files into the Other category. You can review duplicates before saving.',
    bitwardenImportSelect: 'Select CSV file',
    bitwardenImportSelected: 'CSV selected',
    bitwardenImportHint: 'Imported items go into Other. Duplicates can be ignored or replaced before saving.',
    bitwardenImportReview: 'Import review',
    bitwardenImportSummary: 'Import summary',
    bitwardenImportFile: 'File',
    bitwardenImportTotal: 'Total',
    bitwardenImportNew: 'New',
    bitwardenImportDuplicates: 'Duplicates',
    bitwardenImportIgnored: 'Ignored',
    bitwardenImportReplace: 'Replace',
    bitwardenImportIgnore: 'Ignore',
    bitwardenImportToOther: 'Import to Other',
    bitwardenImportClear: 'Clear import',
    bitwardenImportNoFile: 'Select a Chrome or Bitwarden CSV export to continue.',
    removeOtherDuplicates: 'Remove duplicates in Other',
    removeOtherDuplicatesHint: 'Removes repeated items inside the Other folder.',
    removeOtherDuplicatesDone: 'Duplicates in Other removed.',
    removeOtherDuplicatesNone: 'No duplicates found in Other.',
    removeOtherDuplicatesConfirm: 'Remove duplicate entries inside Other?',
  },
  es: {
    welcome: 'Bienvenido a PassVault',
    signIn: 'Entrar',
    signUp: 'Crear cuenta',
    welcomeBack: 'Hola de nuevo',
    signInTitle: 'Entrar en la bóveda',
    createTitle: 'Crea tu bóveda',
    createWarning: 'Guarda bien esta contraseña. Solo tú la conoces y nadie puede recuperarla.',
    verifyTitle: 'Confirma tu email',
    verifyCode: 'Código de 6 dígitos',
    verifyConfirm: 'Confirmar email',
    verifyResend: 'Reenviar código',
    verifyChangeEmail: 'Corregir email',
    switchAccount: 'Cambiar',
    orPassword: 'o con la contraseña',
    opening: 'Abriendo la bóveda...',
    creating: 'Creando la bóveda...',
    connecting: 'Conectando con el servidor...',
    confirming: 'Confirmando...',
    resending: 'Reenviando...',
    passwordsMatch: 'Las contraseñas coinciden',
    passwordTooShort: 'La contraseña necesita al menos 12 caracteres.',
    offline: 'Sin conexión con el servidor. Revisa tu red e inténtalo de nuevo.',
    accountIdentifier: 'Email / Usuario',
    accountIdentifierPlaceholder: 'Introduce tu e-mail',
    createMasterDesc: 'Cree una contraseña maestra segura para su bóveda. No la pierda, no se puede recuperar.',
    unlockDesc: 'Introduzca su contraseña maestra para acceder a su bóveda remota.',
    masterPassword: 'Contraseña Maestra',
    masterPasswordPlaceholder: 'Introduce tu contraseña',
    confirmMasterPassword: 'Confirmar Contraseña',
    createVault: 'Crear bóveda',
    unlockVault: 'Abrir bóveda',
    passwordsMismatch: 'Las contraseñas no coinciden.',
    invalidPassword: 'Contraseña inválida o error de servidor.',
    dashboard: 'Inicio',
    recentlyUsed: 'Usadas recientemente',
    show: 'Mostrar',
    hide: 'Ocultar',
    vaultTitle: 'Tu caja fuerte',
    vaultOf: 'de',
    strongPasswords: 'contraseñas fuertes',
    vaultAllGood: 'Todo está en orden',
    vaultReview: 'Revisar',
    vaultEmpty: 'Aún no tienes contraseñas guardadas',
    reviewTitle: 'Contraseñas para revisar',
    reviewRepeated: 'Repetidas en más de un sitio',
    reviewWeak: 'Débiles',
    reviewMedium: 'Podrían ser más fuertes',
    passwords: 'Contraseñas',
    cards: 'Tarjetas',
    generator: 'Generador',
    settings: 'Ajustes',
    search: 'Buscar...',
    searchVault: 'Buscar en la caja fuerte',
    totalPasswords: 'Total Contraseñas',
    totalCards: 'Total Tarjetas',
    favorites: 'Favoritos',
    quickActions: 'Acciones Rápidas',
    addPassword: 'Nueva contraseña',
    addCard: 'Nueva tarjeta',
    vaultOverview: 'Vista de la Bóveda',
    passwordsSubtitle: 'Una biblioteca de credenciales con lectura rápida, filtros claros y acceso inmediato.',
    protectedEntries: 'Entradas protegidas',
    categoriesLabel: 'Categorías',
    folders: 'Carpetas',
    foldersSubtitle: 'Elige una carpeta para ver las credenciales guardadas dentro.',
    backToFolders: 'Volver a carpetas',
    serviceName: 'Nombre del Servicio / App',
    url: 'Sitio Web / URL',
    username: 'Usuario / Email',
    password: 'Contraseña',
    notes: 'Notas (Opcional)',
    category: 'Categoría',
    save: 'Guardar',
    cancel: 'Cancelar',
    delete: 'Borrar',
    edit: 'Editar',
    copy: 'Copiar',
    copied: '¡Copiado!',
    generate: 'Generar',
    genLength: 'Longitud',
    genCharacters: 'caracteres',
    genTypes: 'Qué caracteres usar',
    genUpper: 'Mayúsculas',
    genLower: 'Minúsculas',
    genNumbers: 'Números',
    genSymbols: 'Símbolos',
    genSave: 'Guardar como nueva contraseña',
    genPhrase: 'Frase fácil de recordar',
    genPhraseTheme: 'Tema, ej.: viajes',
    genPhraseCreate: 'Crear',
    genKeepOne: 'Debe quedar al menos un tipo de caracteres.',
    genPhraseLocal: 'IA no disponible. La frase se creó en este dispositivo.',
    genLess: 'Uno menos',
    genMore: 'Uno más',
    cardNumber: 'Número de Tarjeta',
    cardHolder: 'Titular de la Tarjeta',
    expiry: 'Caducidad (MM/AA)',
    cvv: 'CVV',
    cardLabel: 'Nombre de la tarjeta',
    expiryShort: 'Caducidad',
    cardSecurity: 'Caducidad y seguridad',
    cardColor: 'Color de la tarjeta',
    cardFlipHint: 'Toca la tarjeta para ver el CVV',
    cardsEmpty: 'Aún no tienes tarjetas guardadas',
    pin: 'PIN / Código Secreto',
    theme: 'Tema',
    language: 'Idioma',
    timeout: 'Bloqueo Automático (Minutos)',
    never: 'Nunca',
    logout: 'Bloquear Ahora',
    setAppearance: 'Apariencia',
    setSecurity: 'Seguridad',
    setData: 'Tus datos',
    setAutoLock: 'Bloqueo automático',
    setAutoLockHint: 'Cierra la bóveda tras este tiempo sin uso.',
    setMasterHint: 'Cambia la contraseña que abre la bóveda',
    setBioOn: 'Activada',
    setBioOff: 'Desactivada',
    setBioHint: 'Abre la bóveda con la huella o el rostro.',
    setFill: 'Rellenar en otras apps',
    setFillHint: 'Rellena el usuario y la contraseña en apps y sitios, después de la huella.',
    setFillChoose: 'Falta elegir PassVault en los ajustes de Android. Si ya está marcado, marca otro y vuelve a marcar PassVault.',
    setFillChrome: 'En Chrome falta un paso más: Ajustes, Servicios de autocompletar, Autocompletar con otro servicio.',
    setFillOn: 'Activado',
    setFillOff: 'Desactivado',
    setFillTurnOn: 'Activar',
    setFillPick: 'Elegir PassVault',
    setFillTurnOff: 'Desactivar',
    setFillNeedsLock: 'Protege primero el teléfono con PIN, patrón o huella.',
    setFillError: 'No se pudo cambiar el relleno. Inténtalo de nuevo.',
    setBioAdd: 'Añadir este dispositivo',
    setBackupHint: 'Guardar o restaurar un archivo cifrado',
    setBackupWarn: 'Guarda esta contraseña. Sin ella no podrás abrir la copia.',
    setImportHint: 'Traer contraseñas de un archivo CSV',
    setTrashEmpty: 'Vacía',
    setTrashDays: 'Días hasta eliminarse:',
    setTrashToday: 'Se elimina hoy',
    setOneItem: 'elemento',
    setOneCard: 'tarjeta',
    setOnePassword: 'contraseña',
    changeMasterPassword: 'Cambiar Contraseña Maestra',
    currentMasterPassword: 'Contraseña Maestra Actual',
    newMasterPassword: 'Nueva Contraseña Maestra',
    confirmNewMasterPassword: 'Confirmar Nueva Contraseña',
    updateMasterPassword: 'Actualizar Contraseña',
    masterPasswordUpdated: 'Contraseña maestra actualizada.',
    weak: 'Débil',
    medium: 'Media',
    strong: 'Fuerte',
    noData: 'No se encontraron registros.',
    confirmDelete: '¿Está seguro de que desea borrar este registro?',
    deletePasswordTitle: '¿Borrar contraseña?',
    deletePasswordHint: 'Va a la papelera. Puedes recuperarla en Ajustes durante 30 días.',
    deletePasswordsTitle: '¿Borrar {n} contraseñas?',
    deletePasswordsHint: 'Van a la papelera. Puedes recuperarlas en Ajustes durante 30 días.',
    deleteMore: 'y {n} más',
    listSelect: 'Seleccionar',
    listSelectAll: 'Seleccionar todas',
    listSelectNone: 'Quitar selección',
    listSelectedMany: '{n} seleccionadas',
    listSelectedOne: '1 seleccionada',
    listPick: 'Elige una contraseña para ver el detalle.',
    listAll: 'Todas',
    listFavorites: 'Favoritas',
    listEmpty: 'Todavía no tienes contraseñas.',
    listNoFavorites: 'Marca una contraseña con la estrella para verla aquí.',
    listSearchAll: 'Buscar en todas',
    listCategoryEmpty: 'Sin contraseñas',
    listOptionsFor: 'Opciones de',
    listDedupe: 'Quitar duplicados',
    listView: 'Vista',
    newCategory: 'Nueva Categoría',
    editCategory: 'Editar Categoría',
    categoryName: 'Nombre de la Categoría',
    categoryIcon: 'Icono',
    categoryIconAuto: 'Sigue el nombre de la categoría',
    entryIconAuto: 'Sigue el sitio',
    entryIconChoose: 'Elegir imagen',
    entryIconChange: 'Cambiar',
    entryIconReset: 'Volver al icono automático',
    entryIconError: 'No se pudo leer esa imagen.',
    categoryIconChosen: 'Elegido por ti',
    categoryIconReset: 'Automático',
    categoryIconObjects: 'Objetos',
    categoryIconBrands: 'Marcas',
    all: 'Todos',
    items: 'elementos',
    smartFill: 'Autocompletar (IA)',
    smartFillShort: 'Sugerir',
    generateShort: 'Generar',
    generating: 'Generando...',
    loginWithBiometrics: 'Entrar con Biometría',
    registerBiometrics: 'Registrar Biometría',
    disableBiometrics: 'Desactivar Biometría',
    biometricsSection: 'Biometría / Passkeys',
    biometricAlreadyRegistered: 'Ya existe una passkey en este dispositivo.',
    biometricAlreadyRegisteredHint: 'Desactiva la biometría existente antes de crear otra.',
    backupSection: 'Copia de seguridad y restauración',
    backupDescription: 'Exporta una copia encriptada en el navegador y restáurala sin exponer datos al servidor.',
    backupPassword: 'Contraseña de la copia',
    backupPasswordPlaceholder: 'Usa una contraseña fuerte',
    exportBackup: 'Exportar copia encriptada',
    restoreBackup: 'Restaurar copia',
    trashSection: 'Papelera',
    trashDescription: 'Los elementos eliminados se pueden restaurar o borrar permanentemente. Los elementos de más de 30 días se limpian automáticamente.',
    trashRestore: 'Restaurar',
    trashDeleteForever: 'Borrar definitivamente',
    trashEmpty: 'Vaciar papelera',
    trashEmptyState: 'La papelera está vacía.',
    trashEmptyConfirm: '¿Quieres vaciar toda la papelera?',
    trashDeleteConfirm: '¿Quieres borrar este elemento definitivamente?',
    trashRestored: 'Elemento restaurado.',
    trashDeletedForever: 'Elemento borrado definitivamente.',
    trashEmptied: 'Papelera vaciada.',
    trashRestoreFailed: 'No se pudo restaurar el elemento.',
    trashDeleteFailed: 'No se pudo borrar el elemento.',
    trashEmptyFailed: 'No se pudo vaciar la papelera.',
    bitwardenImportSection: 'Importar desde Chrome o Bitwarden',
    importPanelTitle: 'Importar contraseñas',
    bitwardenImportDescription: 'Importa archivos CSV de Chrome o Bitwarden a la categoría Other. Puedes revisar duplicados antes de guardar.',
    bitwardenImportSelect: 'Seleccionar archivo CSV',
    bitwardenImportSelected: 'CSV seleccionado',
    bitwardenImportHint: 'Los elementos importados entran en Other. Los duplicados pueden ignorarse o sustituirse antes de guardar.',
    bitwardenImportReview: 'Revisión de importación',
    bitwardenImportSummary: 'Resumen de importación',
    bitwardenImportFile: 'Archivo',
    bitwardenImportTotal: 'Total',
    bitwardenImportNew: 'Nuevos',
    bitwardenImportDuplicates: 'Duplicados',
    bitwardenImportIgnored: 'Ignorados',
    bitwardenImportReplace: 'Sustituir',
    bitwardenImportIgnore: 'Ignorar',
    bitwardenImportToOther: 'Importar a Other',
    bitwardenImportClear: 'Limpiar importación',
    bitwardenImportNoFile: 'Selecciona un CSV exportado de Chrome o Bitwarden para continuar.',
    removeOtherDuplicates: 'Eliminar duplicados en Other',
    removeOtherDuplicatesHint: 'Elimina elementos repetidos dentro de la carpeta Other.',
    removeOtherDuplicatesDone: 'Duplicados en Other eliminados.',
    removeOtherDuplicatesNone: 'No encontré duplicados en Other.',
    removeOtherDuplicatesConfirm: '¿Eliminar entradas duplicadas dentro de Other?',
  }
};

const DEFAULT_CATEGORIES = [
  { name: 'Streaming', order: 0 },
  { name: 'Social', order: 1 },
  { name: 'Work', order: 2 },
  { name: 'Finance', order: 3 },
  { name: 'Shopping', order: 4 },
  { name: 'Other', order: 5 },
];

const CATEGORY_NEUTRAL = {
  base: 'hsl(215 34% 66%)',
  dark: 'hsl(215 28% 36%)',
  fill: '#566a88',
};

// Each entry: accent, deep shade for tiles, fill for the category row (shown see-through).
// Vivid, pure hues, ordered so neighbouring categories stay clearly different.
const FOLDER_COLORS = [
  ['#2f8bff', '#0b4fd0', '#1a64e8'], // blue
  ['#ffd000', '#8a5a00', '#ffb700'], // yellow
  ['#1fd65f', '#067a34', '#2ecc62'], // green
  ['#ff3b4e', '#bd1228', '#d92238'], // red
  ['#9a5cff', '#6420d6', '#8744f2'], // violet
  ['#ff8a1f', '#ad4300', '#ff9429'], // orange
  ['#12cdf5', '#036a92', '#2cc8f0'], // cyan
  ['#ff4fa3', '#b81468', '#cf2478'], // pink
  ['#a4e01c', '#426f00', '#93c718'], // lime
  ['#5a68ff', '#3038cc', '#5159f0'], // indigo
  ['#12d6b4', '#04705f', '#1fd0b3'], // turquoise
  ['#dd4dff', '#9417b5', '#b02fd2'], // magenta
];

const createFolderColor = (order = 0) => {
  const seed = Number.isFinite(Number(order)) ? Math.max(0, Math.round(Number(order))) : 0;
  const [base, dark, fill] = FOLDER_COLORS[seed % FOLDER_COLORS.length];
  // Past the last colour the palette repeats in deeper shades.
  const shade = Math.min(36, Math.floor(seed / FOLDER_COLORS.length) * 18);
  const deepen = (color) => (shade ? `color-mix(in srgb, ${color}, black ${shade}%)` : color);
  return { base: deepen(base), dark: deepen(dark), fill: deepen(fill) };
};

const getCategoryTone = (categories, name) => {
  const meta = categories.find((cat) => cat.name === name);
  return !meta || name === 'Other' ? CATEGORY_NEUTRAL : createFolderColor(meta.order);
};

// Deep category colour with a thin bright edge; white text stays readable on it in every theme.
const tileStyle = (tone) => ({
  background: `linear-gradient(165deg, color-mix(in srgb, ${tone.base} 22%, ${tone.dark}), color-mix(in srgb, ${tone.dark} 92%, black) 76%)`,
  boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.3), inset 0 0 0 1px color-mix(in srgb, ${tone.base} 60%, transparent), 0 10px 20px -14px rgb(0 0 0 / 0.6)`,
});

// Blurred light in the corner of a category tile, clipped to the tile.
const TileOrb = ({ tone, large = false }) => (
  <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
    <span className={`absolute rounded-full ${large ? '-right-8 -top-12 h-48 w-48 blur-[30px]' : '-right-7 -top-9 h-32 w-32 blur-[22px]'}`} style={{ background: `color-mix(in srgb, ${tone.base} 68%, black)` }} />
  </span>
);

const lowestFreeOrder = (orders) => {
  const taken = new Set(orders);
  let order = 0;
  while (taken.has(order)) order += 1;
  return order;
};

const normalizeCategories = (input = []) => {
  const items = Array.isArray(input) ? input : [];
  const withIcon = (category, icon) => (cleanCategoryIcon(icon) ? { ...category, icon } : category);
  const normalized = items.map((cat, index) => {
    if (typeof cat === 'string') {
      return { name: cat, order: index };
    }
    if (cat && typeof cat === 'object') {
      return withIcon({
        name: cat.name || cat.title || `Category ${index + 1}`,
        order: Number.isFinite(Number(cat.order)) ? Number(cat.order) : index,
      }, cat.icon);
    }
    return null;
  }).filter(Boolean);

  if (!normalized.some(cat => cat.name === 'Other')) {
    normalized.push({ name: 'Other', order: normalized.length + 1000 });
  }

  // `order` picks the colour, so no two categories may share one; "Other" stays out of the way at the end.
  const used = new Set();
  return normalized
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map((cat) => {
      if (cat.name === 'Other') return withIcon({ name: cat.name, order: Math.max(cat.order, 1000) }, cat.icon);
      const order = used.has(cat.order) ? lowestFreeOrder([...used, ...normalized.filter((other) => other.name !== 'Other').map((other) => other.order)]) : cat.order;
      used.add(order);
      return withIcon({ name: cat.name, order }, cat.icon);
    })
    .sort((a, b) => a.order - b.order);
};

// Picture of a category: brand logo or realistic 3D object (Microsoft Fluent Emoji, MIT).
const CATEGORY_PICTURES = import.meta.glob(['./assets/categories/*.webp', './assets/brands/*.webp'], { eager: true, import: 'default' });
const CategoryPicture = ({ name, icon, className = '' }) => {
  const key = getCategoryIconKey(name, icon);
  return <img src={CATEGORY_PICTURES[`./assets/${isBrandIcon(key) ? 'brands' : 'categories'}/${key}.webp`]} alt="" draggable={false} className={`pv-cat-pic max-w-none shrink-0 ${className}`} />;
};

// Lets the user pick the picture; an empty value follows the category name.
const CategoryIconPicker = ({ name, value, onChange }) => {
  const { t, lang } = useContext(AppContext);
  const current = getCategoryIconKey(name, value);
  const language = Math.max(0, ['pt', 'en', 'es'].indexOf(lang));
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-[var(--text-muted)]">{t('categoryIcon')}</legend>
      <div className="mb-3 flex min-h-[44px] items-center gap-3">
        <CategoryPicture name={name} icon={value} className="h-11 w-11" />
        <p className="min-w-0 flex-1 text-sm text-[var(--text-muted)]">{t(value ? 'categoryIconChosen' : 'categoryIconAuto')}</p>
        {value && <button type="button" onClick={() => onChange('')} className="min-h-[44px] shrink-0 rounded-xl px-3 text-sm font-semibold text-[var(--primary)] hover:bg-[var(--surface-hover)]">{t('categoryIconReset')}</button>}
      </div>
      {[['categoryIconObjects', CATEGORY_OBJECTS], ['categoryIconBrands', CATEGORY_BRANDS]].map(([title, group]) => (
        <div key={title} className="mb-3">
          <p className="mb-1.5 text-sm font-semibold text-[var(--text)]">{t(title)}</p>
          <div className="grid grid-cols-6 gap-1.5">
            {Object.entries(group).map(([key, labels]) => (
              <label key={key} title={labels[language]} className="relative cursor-pointer">
                <input type="radio" name="category-icon" value={key} aria-label={labels[language]} checked={current === key} onChange={() => onChange(key)} className="peer sr-only" />
                <span className={`flex aspect-square items-center justify-center rounded-[14px] transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--primary)] ${current === key ? 'bg-[color-mix(in_srgb,var(--primary)_28%,transparent)] ring-2 ring-[var(--primary)]' : 'hover:bg-[var(--surface-hover)]'}`}>
                  <CategoryPicture icon={key} className="h-9 w-9" />
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
};

const getCategoryName = (category) => (typeof category === 'string' ? category : category?.name || '');
const isSystemCategory = (name) => name === 'Other';
const sortCategoriesForDisplay = (input = []) => normalizeCategories(input).slice().sort((a, b) => {
  const aSystem = isSystemCategory(a.name);
  const bSystem = isSystemCategory(b.name);
  if (aSystem && bSystem) return 0;
  if (aSystem) return 1;
  if (bSystem) return -1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
});
const PREVIEW_PASSWORDS = [
  {
    id: 'demo-1',
    title: 'Netflix',
    url: 'https://netflix.com',
    username: 'andre@example.com',
    password: 'DemoPass!2026',
    notes: 'Subscription account',
    category: 'Streaming',
    favorite: true,
    date: Date.now() - 86400000,
  },
  {
    id: 'demo-2',
    title: 'GitHub',
    url: 'https://github.com',
    username: 'andrebarroso',
    password: 'Vault#Preview88',
    notes: 'Main dev account',
    category: 'Work',
    favorite: false,
    date: Date.now() - 172800000,
  },
  {
    id: 'demo-3',
    title: 'Revolut',
    url: 'https://revolut.com',
    username: 'andre@finance.pt',
    password: 'Secure-Card-11!',
    notes: 'Banking',
    category: 'Finance',
    favorite: true,
    date: Date.now() - 259200000,
  },
];
const PREVIEW_CARDS = [
  {
    id: 'card-demo-1',
    name: 'Main Visa',
    number: '4532123412341234',
    holder: 'ANDRE BARROSO',
    expiry: '09/29',
    cvv: '321',
    pin: '4821',
    color: 'from-blue-600 to-blue-900',
    date: Date.now() - 86400000,
  },
];

const readPreviewState = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const readStoredState = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const normalizeStorageScope = (value = '') => {
  const scope = String(value || '').trim().toLowerCase();
  return scope || 'global';
};

const getVaultStorageScope = (userId = '', identifier = '') => normalizeStorageScope(userId || identifier || 'global');
const getVaultStorageScopes = (userId = '', identifier = '') => {
  const scopes = [userId, identifier]
    .map((value) => String(value || '').trim())
    .filter(Boolean)
    .map((value) => normalizeStorageScope(value));
  return scopes.length ? [...new Set(scopes)] : ['global'];
};
const getPersistedAuthIdentifier = () => {
  const stored = sessionStorage.getItem('pv_auth_identifier') || localStorage.getItem(LAST_AUTH_IDENTIFIER_KEY) || '';
  const normalized = String(stored || '').trim();
  if (normalized.toLowerCase() === 'admin') {
    sessionStorage.removeItem('pv_auth_identifier');
    localStorage.removeItem(LAST_AUTH_IDENTIFIER_KEY);
    return '';
  }
  return normalized;
};
const setPersistedAuthIdentifier = (value = '') => {
  const normalized = String(value || '').trim();
  if (normalized) {
    localStorage.setItem(LAST_AUTH_IDENTIFIER_KEY, normalized);
  } else {
    localStorage.removeItem(LAST_AUTH_IDENTIFIER_KEY);
  }
};

const getScopedStorageKey = (baseKey, scope = 'global') => `${baseKey}:${normalizeStorageScope(scope)}`;

const readScopedStoredState = (baseKey, scope = 'global', fallback) => {
  const scopedKey = getScopedStorageKey(baseKey, scope);
  const scopedValue = readStoredState(scopedKey, undefined);
  if (typeof scopedValue !== 'undefined') return scopedValue;
  const legacyValue = readStoredState(baseKey, undefined);
  if (typeof legacyValue !== 'undefined') return legacyValue;
  return fallback;
};

const writeScopedStoredState = (baseKey, scope = 'global', value) => {
  localStorage.setItem(getScopedStorageKey(baseKey, scope), JSON.stringify(value));
};

const readFromStorageScopes = (baseKey, scopes = [], fallback) => {
  for (const scope of scopes) {
    const value = readScopedStoredState(baseKey, scope, undefined);
    if (typeof value !== 'undefined') return value;
  }
  return fallback;
};

const writeToStorageScopes = (baseKey, scopes = [], value) => {
  const uniqueScopes = scopes.length ? [...new Set(scopes.map((scope) => normalizeStorageScope(scope)))] : ['global'];
  uniqueScopes.forEach((scope) => {
    writeScopedStoredState(baseKey, scope, value);
  });
};

const bytesToBase64 = (bytes) => {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
};

const base64ToBytes = (value = '') => {
  if (!value) return new Uint8Array();
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const generateVaultSalt = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return bytesToBase64(bytes);
};

// The server only ever sees this one-way code, never the key it comes from.
const AUTH_CODE_PREFIX = 'a2:';
const toAuthCode = async (secret) => {
  if (!secret || secret.startsWith(AUTH_CODE_PREFIX)) return secret;
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(`passvault-auth-v2:${secret}`));
  return AUTH_CODE_PREFIX + bytesToBase64(new Uint8Array(digest));
};

// An installed app can be newer than the server, which would then reject every login.
const assertServerIsCurrent = (status) => {
  if (status && !(status.authVersion >= 2)) throw new Error('Atualiza primeiro o PassVault no servidor.');
};

const deriveVaultMaterial = async (password, saltBase64) => {
  const salt = base64ToBytes(saltBase64);
  const passwordKey = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt,
      iterations: VAULT_KDF_ITERATIONS,
    },
    passwordKey,
    256
  );

  const derivedBytes = new Uint8Array(derivedBits);
  const verifier = await toAuthCode(bytesToBase64(derivedBytes));
  const key = await crypto.subtle.importKey(
    'raw',
    derivedBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );

  return { key, verifier, salt: saltBase64 };
};

const generateVaultKeyMaterial = async () => {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const rawBase64 = bytesToBase64(raw);
  const key = await crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );

  return { key, rawBase64 };
};

const importVaultKeyMaterial = async (rawBase64) => {
  const raw = base64ToBytes(rawBase64);
  const key = await crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );

  return { key, rawBase64 };
};

const encryptVaultObject = async (value, key) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = textEncoder.encode(JSON.stringify(value));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return {
    v: 1,
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(encrypted)),
  };
};

const decryptVaultObject = async (value, key) => {
  if (!value || typeof value !== 'object' || value.v !== 1 || !value.iv || !value.data) {
    return value;
  }

  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(value.iv) },
    key,
    base64ToBytes(value.data)
  );
  return JSON.parse(textDecoder.decode(plain));
};

const encryptVaultArray = async (records = [], key) => {
  if (!key) return records;
  return Promise.all((Array.isArray(records) ? records : []).map(record => encryptVaultObject(record, key)));
};

const decryptVaultArray = async (records = [], key) => {
  if (!key) return Array.isArray(records) ? records : [];
  return Promise.all((Array.isArray(records) ? records : []).map(record => decryptVaultObject(record, key)));
};

const normalizeBufferSource = (value) => {
  if (!value) return null;
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return null;
};

const normalizePrfSeed = (value) => {
  const bufferSource = normalizeBufferSource(value);
  if (bufferSource) return bufferSource;
  if (typeof value === 'string') return base64URLStringToBuffer(value);
  return null;
};

const normalizeSearchValue = (value = '') => value.toLowerCase().trim();
const isValidEmail = (value = '') => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

const splitSearchTerms = (value = '') => normalizeSearchValue(value).split(/\s+/).filter(Boolean);

const matchesSearchTerms = (fields = [], terms = []) => {
  if (!terms.length) return true;
  return terms.every((term) => fields.some((field) => String(field || '').toLowerCase().includes(term)));
};

const passwordSearchFields = (password) => [
  password?.title,
  password?.username,
  password?.notes,
  password?.category,
  password?.url,
  ...(Array.isArray(password?.customFields) ? password.customFields.flatMap((field) => [field?.label, field?.secret ? '' : field?.value]) : []),
];

// Custom fields: [{ id, label, value, secret }]. Rows left completely empty are dropped on save.
const cleanCustomFields = (fields) => (Array.isArray(fields) ? fields : [])
  .map((field) => ({ ...field, label: String(field?.label || '').trim(), value: String(field?.value || '') }))
  .filter((field) => field.label || field.value)
  .map((field) => ({ ...field, label: field.label || 'Campo' }));

const cardSearchFields = (card) => [
  card?.name,
  card?.holder,
  card?.number,
  card?.expiry,
];

const resolveGlobalSearchTab = ({ terms = [], passwords = [], cards = [], categories = [], activeTab = 'dashboard' }) => {
  if (!terms.length) return null;

  const cardMatch = cards.some((card) => matchesSearchTerms(cardSearchFields(card), terms));
  const passwordMatch = passwords.some((item) => matchesSearchTerms(passwordSearchFields(item), terms));
  const categoryMatch = categories.some((category) => matchesSearchTerms([getCategoryName(category)], terms));

  if (passwordMatch || categoryMatch) {
    if (!cardMatch) return 'passwords';
    if (activeTab === 'passwords') return 'passwords';
  }

  if (cardMatch) {
    return 'cards';
  }

  if (passwordMatch || categoryMatch) {
    return 'passwords';
  }

  return null;
};

const buildPrfExtensionsForCredentials = (credentials = []) => {
  const evalByCredential = {};
  (Array.isArray(credentials) ? credentials : []).forEach((credential) => {
    if (!credential?.id || !credential?.prfSalt) return;
    const prfSeed = normalizePrfSeed(credential.prfSalt);
    if (!prfSeed) return;
    evalByCredential[credential.id] = {
      first: prfSeed,
    };
  });

  if (Object.keys(evalByCredential).length === 0) return undefined;

  return {
    prf: {
      evalByCredential,
    },
  };
};

const buildPrfExtensionsForSalt = (prfSalt) => {
  const prfSeed = normalizePrfSeed(prfSalt);
  if (!prfSeed) return undefined;
  return {
    prf: {
      eval: {
        first: prfSeed,
      },
    },
  };
};

const mergePasskeyCredential = (base = {}, extra = {}) => {
  const merged = { ...base };
  const fallback = extra || {};
  if (!merged.publicKey && fallback.publicKey) merged.publicKey = fallback.publicKey;
  if (typeof merged.counter !== 'number' && typeof fallback.counter === 'number') merged.counter = fallback.counter;
  if (!merged.credentialDeviceType && fallback.credentialDeviceType) merged.credentialDeviceType = fallback.credentialDeviceType;
  if (typeof merged.credentialBackedUp === 'undefined' && typeof fallback.credentialBackedUp !== 'undefined') {
    merged.credentialBackedUp = fallback.credentialBackedUp;
  }
  return merged;
};

const mergePasskeyCredentialLists = (primary = [], secondary = []) => {
  const secondaryMap = new Map((Array.isArray(secondary) ? secondary : []).map((cred) => [cred?.id, cred]));
  const result = [];
  const seen = new Set();

  (Array.isArray(primary) ? primary : []).forEach((cred) => {
    if (!cred?.id) return;
    const merged = mergePasskeyCredential(cred, secondaryMap.get(cred.id));
    result.push(merged);
    seen.add(cred.id);
  });

  (Array.isArray(secondary) ? secondary : []).forEach((cred) => {
    if (!cred?.id || seen.has(cred.id)) return;
    result.push({ ...cred });
  });

  return result;
};

const importPasskeyDerivedKey = async (prfBytes) => {
  const bytes = normalizeBufferSource(prfBytes);
  if (!bytes) {
    throw new Error('Esta credencial não devolveu um PRF válido.');
  }

  return crypto.subtle.importKey(
    'raw',
    bytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
};

const deriveBackupMaterial = async (password, saltBase64) => {
  const salt = base64ToBytes(saltBase64);
  const passwordKey = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt,
      iterations: VAULT_KDF_ITERATIONS,
    },
    passwordKey,
    256
  );

  const derivedBytes = new Uint8Array(derivedBits);
  const key = await crypto.subtle.importKey(
    'raw',
    derivedBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );

  return { key, salt: saltBase64 };
};

const encryptBackupPayload = async (payload, password) => {
  const salt = bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
  const { key } = await deriveBackupMaterial(password, salt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = textEncoder.encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  return {
    v: 1,
    kind: 'passvault-backup',
    salt,
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(encrypted)),
  };
};

const decryptBackupPayload = async (backup, password) => {
  if (!backup || typeof backup !== 'object' || backup.v !== 1 || backup.kind !== 'passvault-backup' || !backup.salt || !backup.iv || !backup.data) {
    throw new Error('O ficheiro de backup é inválido.');
  }

  const { key } = await deriveBackupMaterial(password, backup.salt);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(backup.iv) },
    key,
    base64ToBytes(backup.data)
  );
  return JSON.parse(textDecoder.decode(plain));
};

const parseLegacyBackupPayload = (backup) => {
  if (!backup || typeof backup !== 'object') return null;
  const hasLegacyShape = Array.isArray(backup.categories) || Array.isArray(backup.passwords) || Array.isArray(backup.cards);
  if (!hasLegacyShape) return null;
  return {
    exportedAt: backup.exportedAt || backup.exported_at || new Date().toISOString(),
    vaultVersion: Number.isFinite(Number(backup.vaultVersion)) ? Number(backup.vaultVersion) : 1,
    categories: Array.isArray(backup.categories) ? backup.categories : DEFAULT_CATEGORIES,
    passwords: Array.isArray(backup.passwords) ? backup.passwords : [],
    cards: Array.isArray(backup.cards) ? backup.cards : [],
  };
};

const parseCsvText = (text = '') => {
  const rows = [];
  let currentRow = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (next === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }

    if (char === ',') {
      currentRow.push(currentCell);
      currentCell = '';
      continue;
    }

    if (char === '\n') {
      currentRow.push(currentCell);
      if (currentRow.some((entry) => String(entry || '').trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
      continue;
    }

    if (char === '\r') {
      continue;
    }

    currentCell += char;
  }

  currentRow.push(currentCell);
  if (currentRow.some((entry) => String(entry || '').trim() !== '')) {
    rows.push(currentRow);
  }

  return rows;
};

const parseBitwardenCsv = (text = '') => {
  const rows = parseCsvText(text);
  if (!rows.length) return [];

  const headers = rows.shift().map((header) => normalizeText(header).replace(/\s+/g, '_'));
  return rows
    .map((cells) => {
      const record = {};
      headers.forEach((header, index) => {
        record[header] = cells[index] ?? '';
      });
      return record;
    })
    .filter((record) => Object.values(record).some((value) => String(value || '').trim() !== ''));
};

// Site identity used to compare accounts: keeps the port (several services can share one address)
// and leaves non-web addresses, such as the android:// ones Chrome exports, as they are.
const getSiteKey = (url = '') => {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https?:/i.test(raw)) return raw.toLowerCase();
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).host.replace(/^www\./, '');
  } catch {
    return raw.toLowerCase();
  }
};

// Exact copies only: entries with different passwords are never treated as the same one.
const buildPasswordDedupeKey = (item = {}) => JSON.stringify([
  normalizeText(item.title || ''),
  normalizeText(item.username || ''),
  getSiteKey(item.url),
  item.password || '',
]);

const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const getDeletedAtValue = (item = {}) => Number(item?.deletedAt || 0);
const isTrashedVaultEntry = (item = {}) => getDeletedAtValue(item) > 0;
const isExpiredTrashEntry = (item = {}) => isTrashedVaultEntry(item) && (Date.now() - getDeletedAtValue(item) > TRASH_RETENTION_MS);
const pruneExpiredTrashEntries = (records = []) => (Array.isArray(records) ? records : []).filter((item) => !isExpiredTrashEntry(item));
const stripTrashMetadata = (item = {}) => {
  const { deletedAt, kind, ...rest } = item;
  return rest;
};

const dedupePasswordsByCategory = (records = [], categoryName = 'Other') => {
  const seen = new Set();
  const removed = [];
  const kept = [];

  (Array.isArray(records) ? records : []).forEach((record) => {
    if ((record?.category || '') !== categoryName) {
      kept.push(record);
      return;
    }

    const key = buildPasswordDedupeKey(record);
    if (!key || seen.has(key)) {
      removed.push(record);
      return;
    }

    seen.add(key);
    kept.push(record);
  });

  return { kept, removed };
};

// An imported account is a duplicate only when both the site and the username are the same.
// Without a site or a username there is less to go on, so the title has to match too.
const findPasswordImportMatch = (item = {}, existing = []) => {
  const title = normalizeText(item.title || '');
  const username = normalizeText(item.username || '');
  const site = getSiteKey(item.url);
  const sameAccount = (Array.isArray(existing) ? existing : []).filter((password) => (
    normalizeText(password.username || '') === username && getSiteKey(password.url) === site
  ));
  const sameTitle = sameAccount.find((password) => normalizeText(password.title || '') === title);
  return sameTitle || (site && username ? sameAccount[0] : null) || null;
};

const mapBitwardenRecordToPassword = (record = {}) => {
  const type = normalizeText(record.type || '');
  const url = String(record.login_uri || record.url || '').trim();
  const username = String(record.login_username || record.username || '').trim();
  const password = String(record.login_password || record.password || '').trim();
  const notes = String(record.notes || record.note || '').trim();
  const title = String(record.name || record.title || '').trim() || getHostname(url) || username || 'Sem nome';
  const favorite = ['1', 'true', 'yes', 'sim'].includes(normalizeText(record.favorite || ''));
  const hasLoginData = title || url || username || password || notes;

  if (type && type !== 'login' && type !== '1') {
    return null;
  }

  if (!hasLoginData) {
    return null;
  }

  return {
    title,
    url,
    username,
    password,
    notes,
    category: 'Other',
    favorite,
  };
};

// ==========================================
// 2. CONTEXT & STATE MANAGEMENT
// ==========================================
const AppContext = createContext();

// The PassVault theme is applied once to every device; after that the user's choice is kept.
const getInitialTheme = () => {
  if (localStorage.getItem('pv_theme_intro') !== '1') {
    localStorage.setItem('pv_theme_intro', '1');
    localStorage.setItem('pv_theme', 'passvault');
  }
  const saved = localStorage.getItem('pv_theme');
  return THEMES[saved] ? saved : 'passvault';
};

const isLightColor = (hex) => {
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return red * 0.299 + green * 0.587 + blue * 0.114 > 150;
};

const AppProvider = ({ children }) => {
  // Settings visuais (mantemos no localStorage para persistência do browser)
  const [theme, setTheme] = useState(getInitialTheme);
  const [lang, setLang] = useState(localStorage.getItem('pv_lang') || 'pt');
  const [timeoutMinutes, setTimeoutMinutes] = useState(Number(localStorage.getItem('pv_timeout')) || 5);

  // Estado de Autenticação
  const [isLocked, setIsLocked] = useState(PREVIEW_MODE ? false : true);
  const [userId, setUserId] = useState(PREVIEW_MODE ? 'preview-user' : (sessionStorage.getItem('pv_user_id') || null));
  const [masterHash, setMasterHash] = useState(PREVIEW_MODE ? 'preview-master' : (sessionStorage.getItem('pv_master_hash') || null));
  const [vaultSalt, setVaultSalt] = useState(PREVIEW_MODE ? null : (sessionStorage.getItem('pv_vault_salt') || null));
  const [vaultVersion, setVaultVersion] = useState(1);
  const [vaultKey, setVaultKey] = useState(null);
  const [vaultKeyRaw, setVaultKeyRaw] = useState(null);
  const [vaultKeyWrapMaster, setVaultKeyWrapMaster] = useState(null);
  const persistedAuthIdentifier = PREVIEW_MODE ? '' : getPersistedAuthIdentifier();
  const initialStorageScope = PREVIEW_MODE
    ? 'preview-user'
    : getVaultStorageScope(sessionStorage.getItem('pv_user_id'), persistedAuthIdentifier);
  const [hasPasskeys, setHasPasskeys] = useState(PREVIEW_MODE ? false : !!readFromStorageScopes(PASSKEY_STORAGE_KEYS.hasPasskeys, getVaultStorageScopes(sessionStorage.getItem('pv_user_id'), persistedAuthIdentifier), false));
  const [passkeyCredentials, setPasskeyCredentials] = useState(
    PREVIEW_MODE ? [] : readFromStorageScopes(PASSKEY_STORAGE_KEYS.credentials, getVaultStorageScopes(sessionStorage.getItem('pv_user_id'), persistedAuthIdentifier), [])
  );
  const [nativeBiometricsEnabled, setNativeBiometricsEnabled] = useState(
    PREVIEW_MODE ? false : readFromStorageScopes(ANDROID_BIOMETRIC_ENABLED_KEY, getVaultStorageScopes(sessionStorage.getItem('pv_user_id'), persistedAuthIdentifier), false)
  );

  // Estado do Cofre (Agora inicializado vazio, preenchido via Postgres)
  const [categories, setCategories] = useState(
    PREVIEW_MODE ? normalizeCategories(readPreviewState('pv_preview_categories', DEFAULT_CATEGORIES)) : normalizeCategories(DEFAULT_CATEGORIES)
  );
  const [passwords, setPasswords] = useState(
    PREVIEW_MODE ? readPreviewState('pv_preview_passwords', PREVIEW_PASSWORDS) : []
  );
  const [cards, setCards] = useState(
    PREVIEW_MODE ? readPreviewState('pv_preview_cards', PREVIEW_CARDS) : []
  );

  const [activeTab, setActiveTab] = useState('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [quickCreate, setQuickCreate] = useState(null);
  // Generated password to start the next "new password" form with.
  const [draftPassword, setDraftPassword] = useState('');
  const [quickEdit, setQuickEdit] = useState(null);
  const [toast, setToast] = useState(null);
  const screenBackHandlerRef = useRef(null);

  // Entries last used on this device: id and time only, never vault contents. Older versions stored just the id.
  const [recentUses, setRecentUses] = useState(() => {
    const stored = readStoredState('pv_recent_ids', []);
    if (!Array.isArray(stored)) return [];
    return stored.map((entry) => (typeof entry === 'string' ? { id: entry, at: null } : entry)).filter((entry) => entry?.id);
  });
  const markUsed = useCallback((id) => {
    setRecentUses((current) => [{ id, at: Date.now() }, ...current.filter((other) => other.id !== id)].slice(0, 20));
  }, []);
  useEffect(() => { localStorage.setItem('pv_recent_ids', JSON.stringify(recentUses)); }, [recentUses]);

  // Guardar apenas configs no localstorage
  useEffect(() => { localStorage.setItem('pv_theme', theme); }, [theme]);
  useEffect(() => { localStorage.setItem('pv_lang', lang); }, [lang]);
  useEffect(() => { localStorage.setItem('pv_timeout', timeoutMinutes); }, [timeoutMinutes]);
  useEffect(() => {
    if (!PREVIEW_MODE) return;
    localStorage.setItem('pv_preview_categories', JSON.stringify(categories));
  }, [categories]);
  useEffect(() => {
    if (!PREVIEW_MODE) return;
    localStorage.setItem('pv_preview_passwords', JSON.stringify(passwords));
  }, [passwords]);
  useEffect(() => {
    if (!PREVIEW_MODE) return;
    localStorage.setItem('pv_preview_cards', JSON.stringify(cards));
  }, [cards]);
  useEffect(() => {
    if (PREVIEW_MODE) return;
    writeToStorageScopes(PASSKEY_STORAGE_KEYS.hasPasskeys, getVaultStorageScopes(userId, getPersistedAuthIdentifier()), !!hasPasskeys);
  }, [hasPasskeys, userId]);
  useEffect(() => {
    if (PREVIEW_MODE) return;
    writeToStorageScopes(PASSKEY_STORAGE_KEYS.credentials, getVaultStorageScopes(userId, getPersistedAuthIdentifier()), passkeyCredentials);
  }, [passkeyCredentials, userId]);
  useEffect(() => {
    if (PREVIEW_MODE) return;
    writeToStorageScopes(ANDROID_BIOMETRIC_ENABLED_KEY, getVaultStorageScopes(userId, getPersistedAuthIdentifier()), !!nativeBiometricsEnabled);
  }, [nativeBiometricsEnabled, userId]);
  useEffect(() => {
    if (PREVIEW_MODE) return;
    if (userId) {
      sessionStorage.setItem('pv_user_id', userId);
    } else {
      sessionStorage.removeItem('pv_user_id');
    }
  }, [userId]);

  useEffect(() => {
    if (PREVIEW_MODE) return;
    const scopes = getVaultStorageScopes(userId, getPersistedAuthIdentifier());
    const storedPasskeys = readFromStorageScopes(PASSKEY_STORAGE_KEYS.credentials, scopes, []);
    const storedHasPasskeys = readFromStorageScopes(PASSKEY_STORAGE_KEYS.hasPasskeys, scopes, null);
    const storedNativeBiometrics = readFromStorageScopes(ANDROID_BIOMETRIC_ENABLED_KEY, scopes, null);
    if (Array.isArray(storedPasskeys)) {
      setPasskeyCredentials(storedPasskeys);
      if (typeof storedHasPasskeys === 'boolean') {
        setHasPasskeys(storedHasPasskeys);
      } else {
        setHasPasskeys(storedPasskeys.some((credential) => credential.wrappedVaultKey && credential.wrappedMasterHash));
      }
    }
    if (typeof storedNativeBiometrics === 'boolean') {
      setNativeBiometricsEnabled(storedNativeBiometrics);
      if (storedNativeBiometrics) {
        setHasPasskeys(true);
      }
    }
  }, [userId]);

  // What the server last had, as agreed with this device: { revision, data, passkeys }.
  const syncBaseRef = useRef(null);
  // One exchange with the server at a time.
  const syncQueueRef = useRef(Promise.resolve());
  // Each time changes from elsewhere are merged in, `syncEpoch` moves together with the state they were merged into.
  // A save prepared from older state is first brought up to date with the merges it missed.
  const mergesRef = useRef([]);
  const [syncEpoch, setSyncEpoch] = useState(0);
  const latestSyncRef = useRef(null);

  const adoptSyncBase = useCallback((revision, data, passkeys = []) => {
    syncBaseRef.current = { revision: Number.isInteger(revision) ? revision : null, data, passkeys };
  }, []);
  const getSyncBase = useCallback(() => syncBaseRef.current, []);
  const waitForSync = useCallback(() => syncQueueRef.current.catch(() => {}), []);

  const syncVault = useCallback(({
    nextCategories = categories,
    nextPasswords = passwords,
    nextCards = cards,
    nextPasskeys = passkeyCredentials,
    currentUserId = userId,
    hash = masterHash,
    key = vaultKey,
    salt = vaultSalt,
    nextVaultKeyWrapMaster = vaultKeyWrapMaster,
    nextVaultVersion = vaultVersion,
    pull = false,
  } = {}) => {
    if (PREVIEW_MODE || isLocked || !hash || !key) return Promise.resolve({ ok: false, skipped: true });

    const readRemote = async (payload) => ({
      revision: Number.isInteger(payload.revision) ? payload.revision : null,
      passkeys: payload.webauthnCredentials || [],
      data: {
        categories: normalizeCategories(payload.categories?.length ? payload.categories : DEFAULT_CATEGORIES),
        passwords: await decryptVaultArray(payload.passwords || [], key),
        cards: await decryptVaultArray(payload.cards || [], key),
      },
    });

    const exchange = async () => {
      let local = {
        categories: nextCategories,
        passwords: pruneExpiredTrashEntries(nextPasswords),
        cards: pruneExpiredTrashEntries(nextCards),
      };
      for (const missed of mergesRef.current.slice(syncEpoch)) local = mergeVault(missed.from, local, missed.to);
      const started = local;
      let passkeys = nextPasskeys;

      const mergeRemote = async (payload) => {
        const remote = await readRemote(payload);
        const base = syncBaseRef.current || remote;
        local = mergeVault(base.data, local, remote.data);
        if (sameData(passkeys, base.passkeys)) passkeys = remote.passkeys;
        syncBaseRef.current = remote;
      };

      try {
        if (pull) {
          const res = await fetch(`${API_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: currentUserId, hash, knownRevision: syncBaseRef.current?.revision ?? undefined }),
          });
          const payload = await res.json().catch(() => ({}));
          if (res.status === 401) {
            // The master password was changed on another device: ask for it instead of retrying the old one.
            setIsLocked(true);
            setMasterHash(null);
            setVaultKey(null);
            setVaultKeyRaw(null);
            return { ok: false };
          }
          if (!res.ok) throw new Error(payload?.error || 'Falha ao atualizar o cofre.');
          if (!payload.unchanged && Number.isInteger(payload.revision)) await mergeRemote(payload);
        }

        for (let attempt = 0; attempt < 5; attempt += 1) {
          const base = syncBaseRef.current;
          if (base && sameData(local, base.data) && sameData(passkeys, base.passkeys)) return { ok: true };

          const res = await fetch(`${API_URL}/sync`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              hash,
              categories: local.categories,
              passwords: await encryptVaultArray(local.passwords, key),
              cards: await encryptVaultArray(local.cards, key),
              userId: currentUserId,
              vaultSalt: salt,
              vaultVersion: nextVaultVersion,
              vaultKeyWrapMaster: nextVaultKeyWrapMaster,
              webauthnCredentials: passkeys,
              baseRevision: base?.revision ?? undefined,
            }),
          });
          const payload = await res.json().catch(() => ({}));
          if (res.ok) {
            adoptSyncBase(payload.revision, local, passkeys);
            return { ok: true };
          }
          if (res.status !== 409 || !Array.isArray(payload.passwords)) throw new Error(payload?.error || 'Falha ao gravar alterações.');
          await mergeRemote(payload);
        }
        throw new Error('Falha ao gravar alterações.');
      } finally {
        if (!sameData(local, started)) {
          const merged = local;
          mergesRef.current.push({ from: started, to: merged });
          setSyncEpoch(mergesRef.current.length);
          // Merge into the state as it is now, which may hold edits made while the request was running.
          setCategories((current) => mergeRecords(started.categories, current, merged.categories, 'name'));
          setPasswords((current) => mergeRecords(started.passwords, current, merged.passwords));
          setCards((current) => mergeRecords(started.cards, current, merged.cards));
        }
        if (passkeys !== nextPasskeys) setPasskeyCredentials(passkeys);
      }
    };

    const run = syncQueueRef.current.catch(() => {}).then(exchange);
    syncQueueRef.current = run;
    return run;
  }, [categories, passwords, cards, passkeyCredentials, isLocked, masterHash, vaultKey, vaultSalt, vaultVersion, vaultKeyWrapMaster, userId, syncEpoch, adoptSyncBase]);

  // Pick up changes made elsewhere (phone, browser extension) when the app comes back to the front.
  useEffect(() => { latestSyncRef.current = syncVault; }, [syncVault]);
  useEffect(() => {
    if (PREVIEW_MODE || isLocked) return undefined;
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 5000) return;
      last = Date.now();
      latestSyncRef.current?.({ pull: true }).catch((err) => console.error('Falha ao atualizar o cofre:', err));
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [isLocked]);

  // Aplicação da Base de Dados PostgreSQL (Auto-Sync)
  const isInitialMount = useRef(true);
  useEffect(() => {
    if (PREVIEW_MODE) return;
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    syncVault().catch(err => console.error("Falha ao sincronizar com Postgres:", err));
  }, [categories, passwords, cards, isLocked, masterHash, vaultKey, vaultSalt, syncVault, userId]);

  // Apply Theme CSS Variables before the first paint
  useLayoutEffect(() => {
    const root = document.documentElement;
    const themeVars = THEMES[theme].vars;
    const light = isLightColor(themeVars['--bg']);
    const vars = {
      '--on-primary': isLightColor(themeVars['--primary']) ? '#111111' : '#ffffff',
      '--hero-from': `color-mix(in srgb, ${themeVars['--primary']} 88%, white)`,
      '--hero-to': `color-mix(in srgb, ${themeVars['--primary']} 86%, black)`,
      '--pv-digit': light ? '#8a5a00' : '#ffd766',
      '--pv-symbol': light ? '#c2410c' : '#ff9a62',
      '--pv-search-edge': light ? themeVars['--primary'] : 'transparent',
      '--pv-status': light ? `color-mix(in srgb, ${themeVars['--primary']} 80%, black)` : 'transparent',
      '--pv-cat-ink': light ? '#14232b' : '#ffffff',
      ...themeVars,
    };
    Object.entries(vars).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeVars['--bg']);
  }, [theme]);

  // Auto-Lock Timeout Logic
  useEffect(() => {
    if (isLocked || timeoutMinutes === 0) return;
    let timer;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setIsLocked(true);
        sessionStorage.removeItem('pv_master_hash');
        sessionStorage.removeItem('pv_vault_salt');
        setMasterHash(null);
        setVaultKey(null);
        setVaultKeyRaw(null);
        setVaultKeyWrapMaster(null);
        setVaultSalt(null);
      }, timeoutMinutes * 60000);
    };
    window.addEventListener('mousemove', resetTimer);
    window.addEventListener('keypress', resetTimer);
    window.addEventListener('touchstart', resetTimer);
    resetTimer();
    return () => {
      clearTimeout(timer);
      window.removeEventListener('mousemove', resetTimer);
      window.removeEventListener('keypress', resetTimer);
      window.removeEventListener('touchstart', resetTimer);
    };
  }, [isLocked, timeoutMinutes]);

  const t = (key) => TRANSLATIONS[lang][key] || key;

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    showToast(t('copied'));
  };

  const registerScreenBackHandler = useCallback((handler) => {
    screenBackHandlerRef.current = handler;
    return () => {
      if (screenBackHandlerRef.current === handler) {
        screenBackHandlerRef.current = null;
      }
    };
  }, []);

  const triggerScreenBackHandler = useCallback(() => {
    if (typeof screenBackHandlerRef.current !== 'function') return false;
    try {
      return !!screenBackHandlerRef.current();
    } catch (error) {
      console.error('Falha no handler de back screen:', error);
      return false;
    }
  }, []);

  const nativeAutofill = useNativeAutofill(!isLocked && masterHash ? getVaultStorageScope(userId, getPersistedAuthIdentifier()) : '', passwords);

  const contextValue = {
    nativeAutofill,
    theme, setTheme, lang, setLang, timeoutMinutes, setTimeoutMinutes,
    isLocked, setIsLocked, userId, setUserId, masterHash, setMasterHash, vaultSalt, setVaultSalt, vaultVersion, setVaultVersion, vaultKey, setVaultKey, vaultKeyRaw, setVaultKeyRaw, vaultKeyWrapMaster, setVaultKeyWrapMaster, hasPasskeys, setHasPasskeys, passkeyCredentials, setPasskeyCredentials,
    categories, setCategories,
    passwords, setPasswords, cards, setCards,
    activeTab, setActiveTab,
    globalSearch, setGlobalSearch,
    quickCreate, setQuickCreate, draftPassword, setDraftPassword,
    quickEdit, setQuickEdit,
    nativeBiometricsEnabled, setNativeBiometricsEnabled,
    registerScreenBackHandler,
    triggerScreenBackHandler,
    syncVault, adoptSyncBase, waitForSync, getSyncBase,
    recentUses, markUsed,
    t, showToast, copyToClipboard
  };

  return (
    <AppContext.Provider value={contextValue}>
      {children}
      {toast && (
        <div role="status" className="fixed bottom-[calc(7rem+env(safe-area-inset-bottom,0px))] left-1/2 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center rounded-2xl bg-[var(--text)] px-5 py-3 text-[var(--bg)] shadow-lg md:bottom-8">
          <Check size={16} className="mr-2" />
          <span className="font-medium">{toast}</span>
        </div>
      )}
    </AppContext.Provider>
  );
};

// ==========================================
// 3. UTILITY COMPONENTS & FUNCTIONS
// ==========================================

const callGemini = async (prompt, schema) => {
  const res = await fetch(`${API_URL}/ai/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, schema, userId: sessionStorage.getItem('pv_user_id') || undefined, hash: sessionStorage.getItem('pv_master_hash') })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'Falha ao contactar a IA.');
  }

  if (!data?.result) {
    throw new Error('IA devolveu uma resposta vazia.');
  }

  return data.result;
};

const normalizeText = (value = '') => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim();

const getHostname = (url = '') => {
  if (!url) return '';
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
  } catch {
    return '';
  }
};

// Short words without accents, so a phrase types the same on any keyboard.
const PHRASE_WORDS = `
  abelha abrigo acorde aldeia alecrim alface almofada amora ancora andorinha anel anzol apito aquario arado areia
  armario arroz asa atlas aveia avenida azeite azulejo bacia balde baleia banco bandeira barco barro batata
  baunilha beijo berlinde bigode bilhete bola bolota bosque botao brisa bronze bule bussola cabana cabide cacau
  cadeira caderno caixa calhau camelo campo canela caneta canoa capa caracol caravela carimbo carvalho casaco
  castelo cavalo cebola cegonha cereja cesto chapeu chave chinelo chuva cidra cinza cisne clarim cobre coelho
  cometa concha coral corda cortina corvo cravo cristal cubo damasco dedal degrau delta diamante disco dragao duna
  eco eixo elefante enxada escada escudo espelho espiga esponja estante estrela falcao farol favo feijao ferro
  figo fita flauta flecha floresta foca fogueira folha forno fraga funil furacao gaivota galo ganso garfo gaveta
  gelo girafa girassol globo golfinho gralha granito grilo groselha gruta harpa hera horta iglu ilha janela
  jangada jardim jarra jasmim javali joaninha lagarto lago lampada lanterna laranja leme lenha leque limao lince
  linho lirio livro lobo lontra louro lua lupa luva macaco madeira malha manta mapa marfim martelo melro mesa
  milho mocho moinho montanha morango mosaico musgo navio neve ninho nogueira novelo nuvem oceano oliveira onda
  orvalho ostra ouro ovelha padaria palha panda papel pardal pedra pena pente pera piano pinhal pipoca pirata
  planeta poco pomar ponte porto prata prego quadro queijo quinta radio raiz raposa rebanho relva remo rio rocha
  roda roma rubi sabao safira sal sapato serra sino sobreiro sofa sombra tambor tapete tartaruga telhado tigre
  tijolo tinta tomate torre trevo trigo trilho tulipa uva vale varanda vela veludo vento vespa viola violino
  vulcao xadrez zebra
`.trim().split(/\s+/);

// The theme alone would be easy to guess, so the strength comes from four words drawn at random.
const buildFallbackPassphrase = (themePrompt = '') => {
  const themeWord = normalizeText(themePrompt)
    .split(/[^a-z0-9]+/i)
    .find((word) => word.length > 3 && !['para', 'tema', 'with'].includes(word));
  const drawn = Array.from({ length: 4 }, () => PHRASE_WORDS[randomIndex(PHRASE_WORDS.length)]);
  const words = [themeWord, ...drawn].filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return `${words.join('-')}-${10 + randomIndex(90)}${'!@#$%&'.charAt(randomIndex(6))}`;
};

const inferUrlFallback = (title = '', url = '') => {
  const trimmedUrl = url?.trim();
  if (trimmedUrl) {
    try {
      return new URL(trimmedUrl.startsWith('http') ? trimmedUrl : `https://${trimmedUrl}`).toString();
    } catch {
      return trimmedUrl;
    }
  }

  const normalizedTitle = normalizeText(title);
  const urlMap = [
    { keywords: ['netflix'], url: 'https://www.netflix.com' },
    { keywords: ['spotify'], url: 'https://www.spotify.com' },
    { keywords: ['youtube'], url: 'https://www.youtube.com' },
    { keywords: ['google', 'gmail', 'drive', 'meet', 'calendar'], url: 'https://www.google.com' },
    { keywords: ['github'], url: 'https://github.com' },
    { keywords: ['gitlab'], url: 'https://gitlab.com' },
    { keywords: ['discord'], url: 'https://discord.com' },
    { keywords: ['facebook', 'meta'], url: 'https://www.facebook.com' },
    { keywords: ['instagram'], url: 'https://www.instagram.com' },
    { keywords: ['linkedin'], url: 'https://www.linkedin.com' },
    { keywords: ['reddit'], url: 'https://www.reddit.com' },
    { keywords: ['twitch'], url: 'https://www.twitch.tv' },
    { keywords: ['amazon'], url: 'https://www.amazon.com' },
    { keywords: ['paypal'], url: 'https://www.paypal.com' },
    { keywords: ['revolut'], url: 'https://www.revolut.com' },
    { keywords: ['wise'], url: 'https://wise.com' },
    { keywords: ['outlook', 'hotmail'], url: 'https://outlook.live.com' },
    { keywords: ['proton'], url: 'https://proton.me' },
    { keywords: ['dropbox'], url: 'https://www.dropbox.com' },
    { keywords: ['steam'], url: 'https://store.steampowered.com' },
    { keywords: ['epic'], url: 'https://store.epicgames.com' },
    { keywords: ['apple'], url: 'https://www.apple.com' },
    { keywords: ['microsoft', 'office', 'teams'], url: 'https://www.microsoft.com' },
  ];

  for (const entry of urlMap) {
    if (entry.keywords.some(keyword => normalizedTitle.includes(normalizeText(keyword)))) {
      return entry.url;
    }
  }

  return '';
};

const generateRandomPassword = (length = 18) => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?-_';
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => chars[value % chars.length]).join('');
};

const STRENGTH_LABELS = { weak: 'Fraca', medium: 'Média', strong: 'Forte' };

const getCardType = (number) => {
  const clean = String(number || '').replace(/\D/g, '');
  if (clean.startsWith('4')) return 'Visa';
  if (/^5[1-5]/.test(clean) || /^2(22[1-9]|2[3-9]|[3-6]|7[01]|720)/.test(clean)) return 'Mastercard';
  if (/^3[47]/.test(clean)) return 'Amex';
  if (/^(50|5[6-9]|6)/.test(clean)) return 'Maestro';
  return '';
};

const formatCardNumber = (number) => {
  return number.replace(/\D/g, '').replace(/(\d{4})/g, '$1 ').trim();
};

const checkPasswordStrength = (pwd) => {
  let score = 0;
  if (!pwd) return { score: 0, label: 'weak', color: 'bg-[var(--danger)]' };
  if (pwd.length > 8) score += 1;
  if (pwd.length > 12) score += 1;
  if (/[A-Z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (score < 3) return { score, label: 'weak', color: 'bg-[var(--danger)]' };
  if (score < 5) return { score, label: 'medium', color: 'bg-yellow-500' };
  return { score, label: 'strong', color: 'bg-[var(--primary)]' };
};

const isNativeBiometricStorageAvailable = () => IS_ANDROID_NATIVE;

const normalizeAndroidBiometricVaultStore = (raw) => {
  if (!raw) return { v: 2, vaults: {} };
  if (typeof raw === 'object' && raw !== null) {
    if (raw.v === 2 && raw.vaults && typeof raw.vaults === 'object') {
      return { v: 2, vaults: raw.vaults };
    }
    if (raw.masterHash || raw.vaultKeyRaw || raw.vaultKeyWrapMaster) {
      return { v: 2, vaults: { global: raw } };
    }
  }
  return { v: 2, vaults: {} };
};

const readAndroidBiometricVault = async (scope = 'global') => {
  if (!isNativeBiometricStorageAvailable()) return null;
  const raw = await SecureStorage.getItem(ANDROID_BIOMETRIC_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const store = normalizeAndroidBiometricVaultStore(parsed);
    return store.vaults?.[normalizeStorageScope(scope)] || store.vaults?.global || null;
  } catch {
    return null;
  }
};

const writeAndroidBiometricVault = async (payload, scope = 'global') => {
  if (!isNativeBiometricStorageAvailable()) return;
  const raw = await SecureStorage.getItem(ANDROID_BIOMETRIC_STORAGE_KEY);
  let store = { v: 2, vaults: {} };
  try {
    store = normalizeAndroidBiometricVaultStore(raw ? JSON.parse(raw) : null);
  } catch {
    store = { v: 2, vaults: {} };
  }
  store.vaults[normalizeStorageScope(scope)] = payload;
  await SecureStorage.setItem(ANDROID_BIOMETRIC_STORAGE_KEY, JSON.stringify(store));
};

const clearAndroidBiometricVault = async (scope = 'global') => {
  if (!isNativeBiometricStorageAvailable()) return;
  const raw = await SecureStorage.getItem(ANDROID_BIOMETRIC_STORAGE_KEY);
  if (!raw) return;
  try {
    const store = normalizeAndroidBiometricVaultStore(JSON.parse(raw));
    const scopedKey = normalizeStorageScope(scope);
    if (store.vaults?.[scopedKey]) {
      delete store.vaults[scopedKey];
    }
    if (!store.vaults || Object.keys(store.vaults).length === 0) {
      await SecureStorage.removeItem(ANDROID_BIOMETRIC_STORAGE_KEY);
      return;
    }
    await SecureStorage.setItem(ANDROID_BIOMETRIC_STORAGE_KEY, JSON.stringify(store));
  } catch {
    await SecureStorage.removeItem(ANDROID_BIOMETRIC_STORAGE_KEY);
  }
};

const authenticateAndroidBiometrics = async (reason) => {
  if (!isNativeBiometricStorageAvailable()) {
    throw new Error('Biometria nativa não disponível.');
  }
  const info = await BiometricAuth.checkBiometry();
  if (!info.isAvailable && !info.deviceIsSecure) {
    throw new Error('A biometria não está disponível neste dispositivo.');
  }
  await BiometricAuth.authenticate({
    reason,
    androidTitle: 'PassVault',
    androidSubtitle: 'Desbloqueio biométrico',
    androidConfirmationRequired: false,
    androidBiometryStrength: AndroidBiometryStrength.weak,
    allowDeviceCredential: true,
  });
};

// Input Component
const Input = ({ label, type = 'text', icon: Icon, rightIcon, onRightIconClick, className = '', ...props }) => (
  <div className={`flex flex-col mb-4 ${className}`}>
    {label && <label className="text-sm font-medium text-[var(--text-muted)] mb-1">{label}</label>}
    <div className="relative flex items-center">
      {Icon && <Icon size={18} className="absolute left-3 text-[var(--text-muted)]" />}
      <input
        type={type}
        className={`w-full bg-[var(--surface-hover)] text-[var(--text)] border border-[var(--border)] rounded-xl py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] transition-all ${Icon ? 'pl-10' : ''} ${rightIcon ? 'pr-10' : ''}`}
        {...props}
      />
      {rightIcon && (
        <button type="button" onClick={onRightIconClick} className="absolute right-3 text-[var(--text-muted)] hover:text-[var(--text)] transition-colors">
          {rightIcon}
        </button>
      )}
    </div>
  </div>
);

// Editor for user-defined fields (title + value) on a password entry.
const CustomFieldsEditor = ({ fields, onChange }) => {
  const list = Array.isArray(fields) ? fields : [];
  const [revealed, setRevealed] = useState({});
  const update = (id, patch) => onChange(list.map((field) => (field.id === id ? { ...field, ...patch } : field)));
  const remove = (id) => onChange(list.filter((field) => field.id !== id));
  const add = () => onChange([...list, { id: `cf-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, label: '', value: '', secret: false }]);
  const inputClass = 'h-11 w-full min-w-0 rounded-[14px] bg-[color-mix(in_srgb,var(--text)_7%,transparent)] px-3.5 text-base text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] focus:ring-2 focus:ring-inset focus:ring-[var(--primary)]';

  return (
    <div>
      <div className="flex items-center justify-between gap-3 pl-1">
        <span className="text-[15px] font-semibold text-[var(--text)]">Campos personalizados</span>
        <button
          type="button"
          onClick={add}
          className="pv-key inline-flex h-11 items-center gap-1.5 rounded-[14px] px-3.5 text-sm font-semibold text-[var(--text)]"
        >
          <Plus size={16} className="text-[var(--primary)]" /> Adicionar campo
        </button>
      </div>

      {list.length > 0 && (
        <div className="mt-3 space-y-2.5">
          {list.map((field) => (
            <div key={field.id} className="pv-well space-y-2 rounded-[20px] p-3">
              <div className="flex items-center gap-2">
                <input
                  value={field.label}
                  onChange={(e) => update(field.id, { label: e.target.value })}
                  placeholder="Título do campo (ex.: PIN, Pergunta secreta)"
                  className={inputClass}
                  aria-label="Título do campo"
                />
                <button
                  type="button"
                  onClick={() => remove(field.id)}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-[var(--text-muted)] transition-colors hover:bg-[var(--danger)]/10 hover:text-[var(--danger)]"
                  title="Remover campo"
                  aria-label="Remover campo"
                >
                  <Trash size={18} />
                </button>
              </div>
              <div className="relative">
                <input
                  type={field.secret && !revealed[field.id] ? 'password' : 'text'}
                  value={field.value}
                  onChange={(e) => update(field.id, { value: e.target.value })}
                  placeholder="Valor"
                  autoComplete="off"
                  className={`${inputClass} ${field.secret ? 'pr-12' : ''}`}
                  aria-label="Valor do campo"
                />
                {field.secret && (
                  <button
                    type="button"
                    onClick={() => setRevealed((current) => ({ ...current, [field.id]: !current[field.id] }))}
                    className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)]"
                    aria-label={revealed[field.id] ? 'Esconder valor' : 'Mostrar valor'}
                  >
                    {revealed[field.id] ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                )}
              </div>
              <label className="flex cursor-pointer items-center min-h-[36px] gap-2.5 px-1 text-sm text-[var(--text-muted)]">
                <input
                  type="checkbox"
                  checked={!!field.secret}
                  onChange={(e) => update(field.id, { secret: e.target.checked })}
                  className="h-[18px] w-[18px] accent-[var(--primary)]"
                />
                Ocultar valor (como uma password)
              </label>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const FormField = ({ label, action, children }) => (
  <div className="pv-form-field flex min-h-[66px] items-center gap-1 pr-2">
    <label className="min-w-0 flex-1 cursor-text py-2.5 pl-4">
      <span className="block text-[13px] font-medium text-[var(--text-muted)]">{label}</span>
      {children}
    </label>
    {action}
  </div>
);

const FORM_INPUT = 'mt-0.5 block w-full min-w-0 bg-transparent text-base font-medium text-[var(--text)] outline-none placeholder:font-normal placeholder:text-[var(--text-muted)]';
const FORM_GROUP = 'pv-well divide-y divide-[color-mix(in_srgb,var(--text)_9%,transparent)] overflow-hidden rounded-[22px]';

const FormFooter = ({ onCancel, onDelete }) => {
  const { t } = useContext(AppContext);
  return (
    <div className="sticky bottom-0 z-10 -mx-3 !-mb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] flex gap-2.5 bg-[var(--surface)] px-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3 shadow-[0_-1px_0_color-mix(in_srgb,var(--text)_9%,transparent)]">
      {onDelete && <button type="button" onClick={onDelete} aria-label={t('delete')} title={t('delete')} className="pv-key flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl text-[var(--danger)]"><Trash size={20} /></button>}
      <button type="button" onClick={onCancel} className="pv-key h-[52px] flex-1 rounded-2xl font-semibold text-[var(--text)]">{t('cancel')}</button>
      <Button type="submit" className="h-[52px] flex-[1.4]">{t('save')}</Button>
    </div>
  );
};

// One form for creating and editing a password, wherever it is opened from.
const PasswordForm = ({ form, setForm, onSubmit, onCancel, onDelete }) => {
  const { categories, t, showToast } = useContext(AppContext);
  const [revealed, setRevealed] = useState(false);
  const [isFilling, setIsFilling] = useState(false);
  const [notice, setNotice] = useState('');
  const [iconUrl, setIconUrl] = useState(form.url);
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  // Wait for a pause in typing before asking for the site's icon.
  useEffect(() => {
    const timer = setTimeout(() => setIconUrl(form.url), 600);
    return () => clearTimeout(timer);
  }, [form.url]);

  const fillUrl = async () => {
    setIsFilling(true);
    try {
      const prompt = `Identifica o URL oficial mais provável para o serviço com o nome "${form.title}" e o URL atual "${form.url}". Responde apenas com um URL completo e válido, incluindo https://, sem texto adicional.`;
      const result = await callGemini(prompt, { type: 'OBJECT', properties: { url: { type: 'STRING' } } });
      const url = result?.url || inferUrlFallback(form.title, form.url);
      setForm((current) => ({ ...current, url: url || current.url }));
      setNotice('');
      showToast('Website preenchido.');
    } catch {
      const url = inferUrlFallback(form.title, form.url);
      setForm((current) => ({ ...current, url: url || current.url }));
      setNotice('IA indisponível. O website foi sugerido a partir do nome, confirma se está certo.');
    } finally {
      setIsFilling(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <EntryHero
        title={form.title || t('addPassword')}
        iconTitle={form.title}
        url={iconUrl}
        icon={form.icon}
        category={form.category}
        closeSpace
        action={(
          <button type="button" onClick={() => set({ favorite: !form.favorite })} aria-pressed={!!form.favorite} aria-label={t('favorites')} title={t('favorites')} className="pv-badge flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px]">
            <Star size={21} className={form.favorite ? 'fill-current text-yellow-300' : ''} />
          </button>
        )}
      />

      <div className={FORM_GROUP}>
        <FormField label={t('serviceName')}>
          <input className={FORM_INPUT} value={form.title || ''} onChange={(e) => set({ title: e.target.value })} placeholder="ex.: Netflix" autoComplete="off" required />
        </FormField>
        <FormField
          label={t('url')}
          action={(
            <button type="button" onClick={fillUrl} disabled={isFilling || (!form.title && !form.url)} aria-label={t('smartFill')} title={t('smartFill')} className="pv-key flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] px-3 text-sm font-semibold text-[var(--text)] disabled:opacity-45">
              {isFilling ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} className="text-[var(--primary)]" />} {t('smartFillShort')}
            </button>
          )}
        >
          <input className={FORM_INPUT} value={form.url || ''} onChange={(e) => set({ url: e.target.value })} placeholder="https://" inputMode="url" autoCapitalize="none" autoComplete="off" />
        </FormField>
      </div>

      <div className={FORM_GROUP}>
        <EntryIconPicker icon={form.icon} url={iconUrl} title={form.title} tone={getCategoryTone(categories, form.category)} onChange={(icon) => set({ icon })} />
      </div>

      {notice && (
        <p role="status" className="flex items-start gap-2 px-1 text-sm text-[var(--text-muted)]"><AlertTriangle size={16} className="mt-0.5 shrink-0 text-[var(--primary)]" /> {notice}</p>
      )}

      <div className={FORM_GROUP}>
        <FormField label={t('username')}>
          <input className={FORM_INPUT} value={form.username || ''} onChange={(e) => set({ username: e.target.value })} placeholder="email ou nome de utilizador" autoCapitalize="none" autoComplete="off" />
        </FormField>
        <div>
          <FormField
            label={t('password')}
            action={(
              <>
                <button type="button" onClick={() => setRevealed((value) => !value)} aria-label={revealed ? t('hide') : t('show')} title={revealed ? t('hide') : t('show')} className="flex h-11 w-10 shrink-0 items-center justify-center rounded-[14px] text-[var(--text-muted)] transition-colors hover:text-[var(--text)]">
                  {revealed ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
                <button type="button" onClick={() => { set({ password: generateRandomPassword() }); setRevealed(true); }} aria-label="Gerar password" className="pv-key flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] px-3 text-sm font-semibold text-[var(--text)]">
                  <RefreshCw size={16} className="text-[var(--primary)]" /> {t('generateShort')}
                </button>
              </>
            )}
          >
            <input className={`${FORM_INPUT} ${form.password ? 'font-mono' : ''}`} type={revealed ? 'text' : 'password'} value={form.password || ''} onChange={(e) => set({ password: e.target.value })} autoComplete="new-password" autoCapitalize="none" spellCheck={false} required />
          </FormField>
          {form.password && <div className="px-4 pb-3.5"><StrengthMeter password={form.password} /></div>}
        </div>
      </div>

      <fieldset>
        <legend className="mb-2.5 pl-1 text-[15px] font-semibold text-[var(--text)]">{t('category')}</legend>
        <div className="flex flex-wrap gap-2">
          {sortCategoriesForDisplay(categories).filter((cat) => cat.name).map((cat) => {
            const selected = form.category === cat.name;
            return (
              <label key={cat.name} className="relative cursor-pointer">
                <input type="radio" name="password-category" value={cat.name} checked={selected} onChange={() => set({ category: cat.name })} className="peer sr-only" />
                <span
                  className={`flex h-11 items-center gap-2 rounded-[14px] px-3.5 text-sm font-semibold transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--primary)] ${selected ? 'text-white' : 'pv-key text-[var(--text)]'}`}
                  style={selected ? tileStyle(getCategoryTone(categories, cat.name)) : undefined}
                >
                  <CategoryPicture name={cat.name} icon={cat.icon} className="h-6 w-6" /> {cat.name}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className={FORM_GROUP}>
        <FormField label={t('notes')}>
          <textarea className={`${FORM_INPUT} resize-none [field-sizing:content]`} rows={2} value={form.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
        </FormField>
      </div>

      <CustomFieldsEditor fields={form.customFields} onChange={(customFields) => set({ customFields })} />

      <FormFooter onCancel={onCancel} onDelete={onDelete} />
    </form>
  );
};

// Button Component
const Button = ({ children, variant = 'primary', icon: Icon, className = '', disabled, ...props }) => {
  const baseStyle = "flex items-center justify-center font-semibold rounded-2xl py-2.5 px-4 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed";
  const variants = {
    primary: "pv-primary text-[var(--on-primary)]",
    secondary: "bg-[var(--surface-hover)] text-[var(--text)] hover:bg-[var(--border)]",
    danger: "border border-[var(--danger)] text-[var(--danger)] hover:bg-[var(--danger)] hover:text-[var(--bg)]",
    ghost: "text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]"
  };
  return (
    <button disabled={disabled} className={`${baseStyle} ${variants[variant]} ${className}`} {...props}>
      {Icon && <Icon size={18} className={children ? 'mr-2' : ''} />}
      {children}
    </button>
  );
};

// Temporary Reveal Wrapper
const SecretText = ({
  text,
  mask = '••••••••',
  showCopy = true,
  containerClassName = '',
  textClassName = '',
  toggleClassName = '',
  copyClassName = '',
}) => {
  const [revealed, setRevealed] = useState(false);
  const { copyToClipboard } = useContext(AppContext);

  const handleReveal = () => {
    setRevealed(true);
    setTimeout(() => setRevealed(false), 5000);
  };

  return (
    <div className={`flex items-center space-x-2 ${containerClassName}`}>
      <span className={`font-mono text-[var(--text)] tracking-wider ${textClassName}`}>
        {revealed ? <ColoredSecret text={text} /> : mask}
      </span>
      <button type="button" aria-label={revealed ? 'Ocultar' : 'Mostrar'} onClick={handleReveal} className={`p-1 text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors ${toggleClassName}`}>
        {revealed ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
      {showCopy && (
        <button type="button" aria-label="Copiar" onClick={() => copyToClipboard(text)} className={`p-1 text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors ${copyClassName}`}>
          <Copy size={16} />
        </button>
      )}
    </div>
  );
};

// Modal Component
const Modal = ({ isOpen, onClose, title, children, hero = false }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 !m-0 flex items-end justify-center bg-black/60 sm:items-center sm:p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-[var(--surface)] rounded-t-[28px] sm:rounded-[28px] w-full max-w-md max-h-[92dvh] overflow-y-auto shadow-2xl animate-in zoom-in-95 duration-200">
        {hero ? (
          <div className={`${hero === 'form' ? 'relative' : 'sticky top-0'} z-20 flex h-0 justify-end`}>
            <button type="button" aria-label="Fechar" onClick={onClose} className="mr-5 mt-5 flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/50"><X size={21} /></button>
          </div>
        ) : (
          <div className="flex justify-between items-center gap-3 pl-5 pr-2.5 py-2.5 sticky top-0 bg-[var(--surface)] z-10">
            <h2 className="min-w-0 truncate font-display text-xl font-extrabold text-[var(--text)]">{title}</h2>
            <button type="button" aria-label="Fechar" onClick={onClose} className={ICON_BUTTON}><X size={22} /></button>
          </div>
        )}
        <div className={`${hero ? 'px-3 pt-3' : 'px-5 pt-1'} pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]`}>{children}</div>
      </div>
    </div>
  );
};

// Colours each character by kind so digits and symbols are easy to tell apart.
const ColoredSecret = ({ text = '' }) => Array.from(String(text)).map((ch, index) => (
  <span
    key={index}
    style={/\p{L}|\s/u.test(ch) ? undefined : { color: /\d/.test(ch) ? 'var(--pv-digit)' : 'var(--pv-symbol)' }}
  >
    {ch}
  </span>
));

const AppLogo = ({ className = 'h-9 w-9' }) => (
  <img src={`${import.meta.env.BASE_URL}favicon.png`} alt="" className={`${className} shrink-0`} />
);

// App Store artwork arrives at this width (see APP_ICON_SIZE in the backend) with a light rim drawn into it.
const APP_ICON_WIDTH = 300;

const ICON_RETRY_MS = [4000, 20000, 90000];

// Tries each address in turn, then the first ones again later in case the network was down.
const IconImage = ({ sources, title, tone, className, emptyClassName }) => {
  const [index, setIndex] = useState(0);
  const [round, setRound] = useState(0);
  const [status, setStatus] = useState('loading');
  const initial = (title || '').trim().charAt(0).toUpperCase();
  const loaded = status === 'ok' || status === 'app';
  const exhausted = index >= sources.length;

  useEffect(() => {
    if (!exhausted || !sources.length) return undefined;
    const again = () => { setIndex(0); setRound((value) => value + 1); };
    const timer = round < ICON_RETRY_MS.length ? setTimeout(again, ICON_RETRY_MS[round]) : null;
    window.addEventListener('online', again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', again);
    };
  }, [exhausted, round, sources.length]);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden font-display font-extrabold text-white ${className} ${loaded ? '' : `${emptyClassName} ${tone ? '' : 'bg-white/20'}`}`}
      style={!loaded && tone ? { background: tileStyle(tone).background } : undefined}
    >
      {!loaded && (initial || <Lock size={16} />)}
      {!exhausted && (
        <img
          key={`${index}-${round}`}
          src={sources[index]}
          alt=""
          loading="lazy"
          className={`h-full w-full object-contain ${status === 'app' ? 'scale-[1.09]' : ''} ${loaded ? '' : 'absolute inset-0 opacity-0'}`}
          onLoad={(event) => setStatus(event.currentTarget.naturalWidth === APP_ICON_WIDTH ? 'app' : 'ok')}
          onError={() => { setStatus('loading'); setIndex((value) => value + 1); }}
        />
      )}
    </div>
  );
};

// Icon at full size with no frame: the one chosen by hand, the site's, or the brand's own logo.
// The coloured initial only shows when there is none.
const EntryIcon = ({ url, title, icon, tone, className = 'h-11 w-11 rounded-[12px]', emptyClassName = 'text-lg' }) => {
  const host = getIconHost(url, title);
  const fixed = getFixedBrand(host);
  const brand = fixed || getBrandKey(title);
  const sources = [
    isChosenIcon(icon) && icon,
    // The version skips answers that browsers kept from the older icon service.
    host && !fixed && `${API_URL}/favicon?v=4&domain=${encodeURIComponent(host)}`,
    brand && CATEGORY_PICTURES[`./assets/brands/${brand}.webp`],
  ].filter(Boolean);
  return <IconImage key={sources.join(' ') || 'none'} sources={sources} title={title} tone={tone} className={className} emptyClassName={emptyClassName} />;
};

const EntryIconPicker = ({ icon, url, title, tone, onChange }) => {
  const { t, showToast } = useContext(AppContext);
  const input = useRef(null);
  const chosen = isChosenIcon(icon);
  const choose = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      onChange(await readIconFile(file));
    } catch {
      showToast(t('entryIconError'));
    }
  };
  return (
    <div className="flex min-h-[64px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
      <EntryIcon url={url} title={title} icon={icon} tone={tone} />
      <div className="min-w-[88px] flex-1">
        <p className="text-sm font-semibold text-[var(--text)]">{t('categoryIcon')}</p>
        <p className="text-sm text-[var(--text-muted)]">{t(chosen ? 'categoryIconChosen' : 'entryIconAuto')}</p>
      </div>
      {chosen && (
        <button type="button" onClick={() => onChange('')} aria-label={t('entryIconReset')} title={t('entryIconReset')} className={ICON_BUTTON}><X size={19} /></button>
      )}
      <button type="button" onClick={() => input.current?.click()} className="pv-key flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] px-3 text-sm font-semibold text-[var(--text)]">
        <ImageIcon size={17} className="text-[var(--primary)]" /> {t(chosen ? 'entryIconChange' : 'entryIconChoose')}
      </button>
      <input ref={input} type="file" accept="image/*" onChange={choose} className="hidden" aria-label={t('entryIconChoose')} />
    </div>
  );
};

const toExternalUrl = (url) => (url.startsWith('http') ? url : `https://${url}`);

const ICON_BUTTON = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]';

const EntryRow = ({ item, onOpen, onDelete, active = false, list = false }) => {
  const { t, categories, copyToClipboard, markUsed } = useContext(AppContext);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const copyPassword = () => {
    markUsed(item.id);
    copyToClipboard(item.password);
    setCopied(true);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className={`flex items-center transition-colors ${list ? 'rounded-[18px] px-2 sm:px-3' : ''} ${active ? 'bg-[color-mix(in_srgb,var(--primary)_14%,transparent)]' : list ? 'hover:bg-[color-mix(in_srgb,var(--text)_5%,transparent)]' : ''}`} aria-current={active ? 'true' : undefined}>
      <button type="button" onClick={onOpen} className={`flex min-w-0 flex-1 items-center gap-3.5 rounded-[16px] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)] ${list ? 'py-3' : 'py-2.5'}`}>
        <EntryIcon url={item.url} icon={item.icon} title={item.title} tone={getCategoryTone(categories, item.category)} className={list ? 'h-12 w-12 rounded-[13px]' : undefined} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className={`truncate font-semibold text-[var(--text)] ${list ? 'text-[17px] leading-snug' : 'text-base'}`}>{item.title}</span>
            {item.favorite && <Star size={14} aria-hidden="true" className="shrink-0 fill-current text-yellow-500" />}
          </span>
          <span className="block truncate text-sm text-[var(--text-muted)]">{item.username || '—'}</span>
        </span>
      </button>
      {item.url && (
        <a href={toExternalUrl(item.url)} target="_blank" rel="noopener noreferrer" className={`${ICON_BUTTON} hidden sm:inline-flex`} title="Abrir site" aria-label={`Abrir site de ${item.title}`}>
          <ExternalLink size={18} />
        </a>
      )}
      <button type="button" onClick={copyPassword} className={`${ICON_BUTTON} ${list ? '' : '-mr-2.5'}`} title="Copiar password" aria-label={`Copiar password de ${item.title}`}>
        {copied ? <Check size={20} strokeWidth={2.6} className="text-[#46b97a]" /> : <Copy size={19} />}
      </button>
      {onDelete && (
        <button type="button" onClick={onDelete} className={`${ICON_BUTTON} hover:!text-[var(--danger)]`} title={t('delete')} aria-label={`${t('delete')} ${item.title}`}>
          <Trash size={19} />
        </button>
      )}
    </div>
  );
};

const DetailField = ({ label, children, action }) => (
  <div className="flex min-h-[64px] items-center gap-2 border-b border-[var(--border)] py-2">
    <div className="min-w-0 flex-1">
      <p className="text-sm text-[var(--text-muted)]">{label}</p>
      <div className="break-words text-base font-medium text-[var(--text)]">{children}</div>
    </div>
    {action}
  </div>
);

const CopyFieldButton = ({ label, onClick }) => (
  <button type="button" onClick={onClick} className={`${ICON_BUTTON} -mr-2.5`} title={`Copiar ${label}`} aria-label={`Copiar ${label}`}>
    <Copy size={19} />
  </button>
);

// Coloured header shared by the password detail and the password form.
const EntryHero = ({ title, iconTitle = title, url, icon, category, action, closeSpace = false }) => {
  const { categories } = useContext(AppContext);
  const tone = getCategoryTone(categories, category);
  return (
    <div className="relative rounded-[22px] p-4 text-white transition-[background] duration-300" style={tileStyle(tone)}>
      <TileOrb tone={tone} large />
      <div className={`relative ${closeSpace ? 'pr-14' : ''}`}>
        <EntryIcon url={url} icon={icon} title={iconTitle} className="h-16 w-16 rounded-[17px]" emptyClassName="text-[28px] [&>svg]:h-7 [&>svg]:w-7" />
      </div>
      <div className="relative mt-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-[26px] font-extrabold leading-tight tracking-tight">{title}</h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-[15px] text-white/90"><CategoryPicture name={category} icon={categories.find((cat) => cat.name === category)?.icon} className="h-6 w-6" /><span className="truncate">{category}</span></p>
        </div>
        {action}
      </div>
    </div>
  );
};

const STRENGTH_TONES = { weak: 'var(--danger)', medium: '#e5a50a', strong: '#2fb56f' };

const StrengthMeter = ({ password, note }) => {
  const strength = checkPasswordStrength(password);
  const filled = { weak: 1, medium: 2, strong: 3 }[strength.label];
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="flex w-24 shrink-0 gap-1">
        {[1, 2, 3].map((step) => (
          <span key={step} className="h-1.5 flex-1 rounded-full transition-colors duration-300" style={{ background: step <= filled ? STRENGTH_TONES[strength.label] : 'color-mix(in srgb, var(--text) 14%, transparent)' }} />
        ))}
      </span>
      <span className="min-w-0 text-sm font-medium text-[var(--text)]">{STRENGTH_LABELS[strength.label]}{note ? `, ${note}` : ''}</span>
    </div>
  );
};

// Everything about one password. Used in the mobile sheet, the desktop panel and the home screen.
const PasswordDetail = ({ item, onEdit, onDelete, closeSpace = false }) => {
  const { passwords, copyToClipboard, markUsed, t } = useContext(AppContext);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!revealed) return undefined;
    const timer = setTimeout(() => setRevealed(false), 8000);
    return () => clearTimeout(timer);
  }, [revealed]);

  const reuseCount = item.password ? passwords.filter((other) => other.id !== item.id && other.password === item.password && !isTrashedVaultEntry(other)).length : 0;

  return (
    <div className="space-y-4">
      <EntryHero
        title={item.title}
        url={item.url}
        icon={item.icon}
        category={item.category}
        closeSpace={closeSpace}
        action={item.favorite && <Star size={22} aria-label={t('favorites')} className="mb-1 shrink-0 fill-current text-yellow-300" />}
      />

      <div className="pv-well space-y-4 rounded-[22px] p-4">
        <p className="flex min-h-[44px] w-full items-center break-all font-mono text-2xl font-semibold leading-tight text-[var(--text)]" aria-label={revealed ? undefined : 'Palavra-passe oculta'}>
          {revealed ? <span><ColoredSecret text={item.password} /></span> : <span className="tracking-[0.12em] text-[var(--text-muted)]">••••••••••</span>}
        </p>
        {item.password && <StrengthMeter password={item.password} note={reuseCount > 0 ? `repetida em mais ${reuseCount} ${reuseCount === 1 ? 'sítio' : 'sítios'}` : ''} />}
        <div className="flex gap-2.5">
          <Button type="button" onClick={() => { markUsed(item.id); copyToClipboard(item.password); }} icon={Copy} className="h-12 flex-1">{t('copy')}</Button>
          <button type="button" onClick={() => { markUsed(item.id); setRevealed((value) => !value); }} className="pv-key flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-semibold text-[var(--text)]">
            {revealed ? <EyeOff size={18} /> : <Eye size={18} />} {revealed ? t('hide') : t('show')}
          </button>
        </div>
      </div>

      <div className="pv-well divide-y divide-[color-mix(in_srgb,var(--text)_9%,transparent)] rounded-[22px] px-4 [&>*]:border-b-0">
        <DetailField label={t('username')} action={item.username && <CopyFieldButton label={t('username')} onClick={() => copyToClipboard(item.username)} />}>
          {item.username || '—'}
        </DetailField>
        {item.url && (
          <DetailField
            label={t('url')}
            action={(
              <a href={toExternalUrl(item.url)} target="_blank" rel="noopener noreferrer" className={`${ICON_BUTTON} -mr-2.5`} title="Abrir site" aria-label={`Abrir site de ${item.title}`}>
                <ExternalLink size={19} />
              </a>
            )}
          >
            {item.url}
          </DetailField>
        )}
        {Array.isArray(item.customFields) && item.customFields.map((field, index) => (
          <DetailField
            key={field.id || `${field.label}-${index}`}
            label={field.label}
            action={!field.secret && field.value && <CopyFieldButton label={field.label} onClick={() => copyToClipboard(field.value)} />}
          >
            {field.secret ? <SecretText text={field.value} textClassName="min-w-0 flex-1 break-all" /> : (field.value || '—')}
          </DetailField>
        ))}
        {item.notes && (
          <DetailField label="Notas"><span className="whitespace-pre-wrap">{item.notes}</span></DetailField>
        )}
      </div>

      {item.date && (
        <p className="px-1 text-sm text-[var(--text-muted)]">
          Última alteração: {new Date(item.date).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' })}
        </p>
      )}

      <div className="flex gap-2.5">
        <button type="button" onClick={onEdit} className="pv-key flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-semibold text-[var(--text)]"><Edit size={18} /> {t('edit')}</button>
        <button type="button" onClick={onDelete} className="pv-key flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-semibold text-[var(--danger)]"><Trash size={18} /> {t('delete')}</button>
      </div>
    </div>
  );
};

// `id` is what gets stored on the card. It keeps the class names of earlier versions so older installs still colour it.
const CARD_FINISHES = [
  { id: 'from-blue-600 to-blue-900', name: 'Azul', from: '#2f6bff', to: '#142a78' },
  { id: 'from-gray-700 to-blue-900', name: 'Noite', from: '#3d5a80', to: '#0c1b33' },
  { id: 'from-gray-700 to-black', name: 'Grafite', from: '#4b515c', to: '#0b0c10' },
  { id: 'from-orange-500 to-black', name: 'Bronze', from: '#a9793c', to: '#2b1a0c' },
  { id: 'from-orange-500 to-red-600', name: 'Laranja', from: '#f0702a', to: '#a3260f' },
  { id: 'from-orange-500 to-rose-900', name: 'Vermelho', from: '#dc2d2d', to: '#6b0b1a' },
  { id: 'from-rose-500 to-rose-900', name: 'Rosa', from: '#e23d72', to: '#7a1038' },
  { id: 'from-purple-600 to-purple-900', name: 'Roxo', from: '#8b3ff0', to: '#3a1075' },
  { id: 'from-emerald-500 to-blue-900', name: 'Turquesa', from: '#128c94', to: '#0a3350' },
  { id: 'from-emerald-500 to-emerald-900', name: 'Verde', from: '#159a62', to: '#07402d' },
];

const getCardFinish = (id) => CARD_FINISHES.find((finish) => finish.id === id) || CARD_FINISHES[0];

const cardFinishStyle = (finish) => ({
  background: `radial-gradient(110% 95% at 8% 0%, rgb(255 255 255 / 0.26), transparent 55%), linear-gradient(118deg, transparent 40%, rgb(255 255 255 / 0.1) 50%, transparent 60%), linear-gradient(145deg, ${finish.from}, ${finish.to})`,
});

// Suggested finish for a new card, from the bank's name.
const BANK_FINISHES = [
  [/millennium|bcp/i, 'from-rose-500 to-rose-900'],
  [/santander/i, 'from-orange-500 to-rose-900'],
  [/revolut|curve|black/i, 'from-gray-700 to-black'],
  [/novo ?banco|agr[ií]cola|wise/i, 'from-emerald-500 to-emerald-900'],
  [/moey|n26/i, 'from-emerald-500 to-blue-900'],
  [/bpi|\bing\b/i, 'from-orange-500 to-red-600'],
  [/montepio|gold/i, 'from-orange-500 to-black'],
  [/nubank/i, 'from-purple-600 to-purple-900'],
  [/caixa|cgd|activo/i, 'from-blue-600 to-blue-900'],
];

const maskedCardNumber = (number) => {
  const digits = String(number || '').replace(/\D/g, '');
  if (!digits) return '•••• •••• •••• ••••';
  const masked = digits.replace(/\d(?=\d{4})/g, '•');
  // Amex numbers have 15 digits, printed as 4-6-5.
  return digits.length === 15 ? masked.replace(/^(.{4})(.{6})/, '$1 $2 ') : masked.replace(/(.{4})(?=.)/g, '$1 ');
};

const CardNetwork = ({ type }) => {
  if (type === 'Visa') return <span className="font-display text-[8cqw] font-black italic leading-none tracking-[-0.06em]">VISA</span>;
  if (type === 'Amex') return <span className="rounded-[1cqw] bg-white/95 px-[1.8cqw] py-[1.2cqw] font-display text-[4.4cqw] font-black leading-none text-[#1767b1]">AMEX</span>;
  if (type === 'Mastercard' || type === 'Maestro') {
    const [left, right, middle] = type === 'Maestro' ? ['#0f9bd8', '#e3202b', '#6c6bbd'] : ['#e3202b', '#f59d1c', '#ff5f1f'];
    return (
      <svg viewBox="0 0 48 30" className="h-[9.6cqw] w-auto" role="img" aria-label={type}>
        <circle cx="15" cy="15" r="14" fill={left} />
        <circle cx="33" cy="15" r="14" fill={right} />
        <path d="M24 4.3a14 14 0 0 1 0 21.4 14 14 0 0 1 0-21.4z" fill={middle} />
      </svg>
    );
  }
  return null;
};

const VisualCard = ({ card, onClick, flipped = false, plain = false, label }) => {
  const style = cardFinishStyle(getCardFinish(card.color));
  const Root = onClick ? 'button' : 'div';
  return (
    <Root {...(onClick ? { type: 'button', onClick, 'aria-label': label } : {})} className="pv-card block w-full text-left text-white">
      <span className={`pv-card-inner ${flipped ? 'is-flipped' : ''}`}>
        <span className="pv-card-face" style={style} aria-hidden={flipped}>
          <svg aria-hidden="true" viewBox="0 0 200 200" className="absolute -bottom-[38%] -right-[16%] h-[135%] text-white/[0.09]" fill="none" stroke="currentColor">
            {[34, 48, 62, 76, 90].map((radius) => <circle key={radius} cx="100" cy="100" r={radius} strokeWidth="1" />)}
            <circle cx="100" cy="100" r="97" strokeWidth="5" strokeDasharray="1.6 8.56" />
          </svg>
          <span className="relative flex h-full flex-col justify-between p-[6.2cqw]">
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0 truncate font-display text-[5.6cqw] font-extrabold leading-tight">{card.name || 'O teu cartão'}</span>
              {!plain && (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[7.4cqw] w-[7.4cqw] shrink-0 text-white/85" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 9.2a6 6 0 0 1 0 5.6M10 6.8a10.5 10.5 0 0 1 0 10.4M14 4.4a15.5 15.5 0 0 1 0 15.2" />
                </svg>
              )}
            </span>
            <svg aria-hidden="true" viewBox="0 0 46 34" className="h-[9.8cqw] w-[13.2cqw]">
              <defs><linearGradient id="pv-chip" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fbe7ab" /><stop offset="0.5" stopColor="#d9ae55" /><stop offset="1" stopColor="#a87a2a" /></linearGradient></defs>
              <rect x="0.5" y="0.5" width="45" height="33" rx="7" fill="url(#pv-chip)" stroke="#8a6320" strokeOpacity="0.5" />
              <path d="M0 11.5h14M0 22.5h14M32 11.5h14M32 22.5h14M14 4.5v25M32 4.5v25M14 4.5C14 2 16 .8 18 .8M32 4.5C32 2 30 .8 28 .8M14 29.5c0 2.500 2 3.700 4 3.700M32 29.500c0 2.500-2 3.700-4 3.700" fill="none" stroke="#6f4d14" strokeOpacity="0.6" strokeWidth="1.1" />
            </svg>
            <span className="block whitespace-nowrap font-mono text-[6.3cqw] font-semibold tracking-[0.02em] [text-shadow:0_1px_1px_rgb(0_0_0/0.35)]">{maskedCardNumber(card.number)}</span>
            <span className="flex min-h-[9.6cqw] items-end justify-between gap-3">
              <span className="flex min-w-0 items-end gap-[5cqw] text-[3.9cqw] font-semibold leading-tight">
                <span className="truncate">{card.holder || 'NOME DO TITULAR'}</span>
                <span className="shrink-0 font-mono">{card.expiry || 'MM/AA'}</span>
              </span>
              <span className="shrink-0"><CardNetwork type={getCardType(card.number)} /></span>
            </span>
          </span>
        </span>
        <span className="pv-card-face pv-card-back" style={style} aria-hidden={!flipped}>
          <span className="absolute inset-x-0 top-[13%] h-[21%] bg-black/80" />
          <span className="absolute inset-x-[6.2cqw] top-[45%] flex h-[17%] items-stretch">
            <span className="flex-1 rounded-l-[1.2cqw] bg-[repeating-linear-gradient(0deg,#f4f1ea_0_1.300cqw,#dfd9cc_1.300cqw_1.700cqw)]" />
            <span className="flex min-w-[17cqw] items-center justify-center rounded-r-[1.2cqw] bg-white px-[2.4cqw] font-mono text-[5.6cqw] font-bold text-[#15181d]">{flipped ? (card.cvv || '•••') : '•••'}</span>
          </span>
          <span className="absolute inset-x-[6.2cqw] bottom-[6.2cqw] flex items-end justify-between text-[3.9cqw] font-semibold">
            <span>Código de segurança (CVV)</span>
            <CardNetwork type={getCardType(card.number)} />
          </span>
        </span>
      </span>
    </Root>
  );
};

// ==========================================
// 4. SCREENS
// ==========================================

const AuthScreen = () => {
  const {
    userId,
    setUserId,
    setMasterHash,
    setIsLocked,
    t,
    setPasswords,
    setCards,
    setCategories,
    vaultSalt,
    setVaultSalt,
    setVaultKey,
    setVaultKeyRaw,
    setVaultKeyWrapMaster,
    setVaultVersion,
    setPasskeyCredentials,
    setHasPasskeys,
    setNativeBiometricsEnabled,
    hasPasskeys,
    passkeyCredentials,
    nativeBiometricsEnabled, adoptSyncBase, waitForSync } = useContext(AppContext);
  const [identifier, setIdentifier] = useState(() => {
    const storedIdentifier = getPersistedAuthIdentifier();
    return storedIdentifier && storedIdentifier !== 'admin' ? storedIdentifier : '';
  });
  // Someone has signed in on this device before, so the screen can greet them instead of asking for the email.
  const [isKnownAccount, setIsKnownAccount] = useState(!!identifier);
  const [showPwd, setShowPwd] = useState(false);
  const pwdInputRef = useRef(null);
  const [pwd, setPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [error, setError] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [verificationMessage, setVerificationMessage] = useState('');
  const [isVerificationPending, setIsVerificationPending] = useState(false);
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [isResendingCode, setIsResendingCode] = useState(false);
  const [isSetupState, setIsSetupState] = useState(!identifier);
  const [isLoading, setIsLoading] = useState(true);
  const [isBiometricLoading, setIsBiometricLoading] = useState(false);
  const pendingRegistrationRef = useRef(null);

  useEffect(() => {
    const storedIdentifier = getPersistedAuthIdentifier() || '';
    const storedUserId = sessionStorage.getItem('pv_user_id') || '';
    const statusUrl = storedIdentifier
      ? `${API_URL}/status?identifier=${encodeURIComponent(storedIdentifier)}`
      : `${API_URL}/status`;
    const passkeyUrl = storedIdentifier
      ? `${API_URL}/passkeys/status?identifier=${encodeURIComponent(storedIdentifier)}`
      : (storedUserId ? `${API_URL}/passkeys/status?userId=${encodeURIComponent(storedUserId)}` : `${API_URL}/passkeys/status`);

    Promise.all([
      fetch(statusUrl).then((res) => res.json()),
      fetch(passkeyUrl).then((res) => res.json()).catch(() => ({})),
    ])
      .then(([vaultStatus, passkeyStatus]) => {
        setIsSetupState(!vaultStatus.isSetup);
        setVaultSalt(vaultStatus.vaultSalt || null);
        setVaultVersion(vaultStatus.vaultVersion || 1);
        // Without a stored account the server answers with the vault owner's, which must not be shown to someone else.
        if (vaultStatus.user && storedIdentifier) {
          const resolvedIdentifier = vaultStatus.user.email || vaultStatus.user.username || '';
          if (resolvedIdentifier && resolvedIdentifier.toLowerCase() !== 'admin') {
            setIdentifier(resolvedIdentifier);
            sessionStorage.setItem('pv_auth_identifier', resolvedIdentifier);
            setPersistedAuthIdentifier(resolvedIdentifier);
          } else {
            setIdentifier('');
            setIsKnownAccount(false);
            sessionStorage.removeItem('pv_auth_identifier');
            localStorage.removeItem(LAST_AUTH_IDENTIFIER_KEY);
          }
          setUserId(vaultStatus.user.id || null);
        }
        const nextHasPasskeys = IS_ANDROID_NATIVE
          ? nativeBiometricsEnabled
          : (typeof passkeyStatus.hasPasskeys === 'boolean'
            ? passkeyStatus.hasPasskeys
            : !!vaultStatus.hasPasskeys);
        const storedScope = getVaultStorageScope(storedUserId || storedIdentifier);
        const storedPasskeys = readScopedStoredState(PASSKEY_STORAGE_KEYS.credentials, storedScope, []);
        const nextPasskeys = mergePasskeyCredentialLists(
          Array.isArray(passkeyStatus.credentials) ? passkeyStatus.credentials : [],
          storedPasskeys,
        );
        setHasPasskeys(IS_ANDROID_NATIVE ? nativeBiometricsEnabled : (nextHasPasskeys || nextPasskeys.length > 0));
        setPasskeyCredentials(nextPasskeys);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error("API Error:", err);
        setError(t('offline'));
        setIsLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t changes on every render
  }, [setHasPasskeys, setVaultSalt, setVaultVersion, nativeBiometricsEnabled, setUserId]);

  const legacyHash = (str) => toAuthCode(btoa(str));

  const loadVaultData = async (savedMasterHash, vaultKeyInstance, vaultKeyRawValue = null, nextUser = null) => {
    await waitForSync();
    // Biometrics set up before this change still hold the old value.
    const masterHashValue = await toAuthCode(savedMasterHash);
    if (IS_ANDROID_NATIVE) {
      const statusRes = await fetch(`${API_URL}/status`);
      if (statusRes.ok) assertServerIsCurrent(await statusRes.json());
    }
    const activeUserId = nextUser?.id || userId || null;
    const res = await fetch(`${API_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: identifier.trim(),
        userId: activeUserId,
        hash: masterHashValue
      })
    });

    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      throw new Error(payload?.error || t('invalidPassword'));
    }

    const data = await res.json();
    const nextCategories = normalizeCategories((Array.isArray(data.categories) && data.categories.length > 0) ? data.categories : DEFAULT_CATEGORIES);
    const savedPasswords = await decryptVaultArray(data.passwords || [], vaultKeyInstance);
    const savedCards = await decryptVaultArray(data.cards || [], vaultKeyInstance);
    const nextPasswords = pruneExpiredTrashEntries(savedPasswords);
    const nextCards = pruneExpiredTrashEntries(savedCards);
    const nextPasskeys = data.webauthnCredentials || [];
    adoptSyncBase(data.revision, { categories: nextCategories, passwords: savedPasswords, cards: savedCards }, nextPasskeys);

    setCategories(nextCategories);
    setPasswords(nextPasswords);
    setCards(nextCards);
    setMasterHash(masterHashValue);
    setVaultSalt(data.vaultSalt || null);
    setVaultVersion(data.vaultVersion || 1);
    setVaultKey(vaultKeyInstance);
    setVaultKeyRaw(vaultKeyRawValue);
    setVaultKeyWrapMaster(data.vaultKeyWrapMaster || null);
    const nextActiveUserId = nextUser?.id || data.user?.id || userId || null;
    if (nextActiveUserId) {
      setUserId(nextActiveUserId);
      sessionStorage.setItem('pv_user_id', nextActiveUserId);
    }
    setPasskeyCredentials(nextPasskeys);
    setHasPasskeys(nextPasskeys.some((credential) => credential.wrappedVaultKey && credential.wrappedMasterHash) || nativeBiometricsEnabled);
    sessionStorage.setItem('pv_master_hash', masterHashValue);
    if (data.vaultSalt) {
      sessionStorage.setItem('pv_vault_salt', data.vaultSalt);
    }
    setError('');
    setIsLocked(false);
  };

  const resetPendingRegistration = () => {
    pendingRegistrationRef.current = null;
    setVerificationCode('');
    setVerificationMessage('');
    setIsVerificationPending(false);
  };

  const handleSetup = async (e) => {
    e.preventDefault();
    if (pwd !== confirmPwd) { setError(t('passwordsMismatch')); return; }
    if (pwd.length < MIN_MASTER_LENGTH) { setError(t('passwordTooShort')); return; }
    const normalizedIdentifier = identifier.trim().toLowerCase();
    if (!isValidEmail(normalizedIdentifier)) {
      setError('Usa um email válido para confirmar a conta.');
      return;
    }

    setIsLoading(true);
    try {
      const salt = generateVaultSalt();
      const material = await deriveVaultMaterial(pwd, salt);
      const vaultKeyMaterial = await generateVaultKeyMaterial();
      const vaultKeyWrapMaster = await encryptVaultObject(vaultKeyMaterial.rawBase64, material.key);

      const res = await fetch(`${API_URL}/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: normalizedIdentifier,
          hash: material.verifier,
          salt,
          vaultKeyWrapMaster,
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Erro de servidor");
      }
      await res.json().catch(() => ({}));
      pendingRegistrationRef.current = {
        identifier: normalizedIdentifier,
        masterHash: material.verifier,
        vaultSalt: salt,
        vaultVersion: 2,
        vaultKeyRaw: vaultKeyMaterial.rawBase64,
        vaultKey: vaultKeyMaterial.key,
        vaultKeyWrapMaster,
      };
      setIdentifier(normalizedIdentifier);
      sessionStorage.setItem('pv_auth_identifier', normalizedIdentifier);
      setPersistedAuthIdentifier(normalizedIdentifier);
      setVerificationMessage(`Enviámos um código para ${normalizedIdentifier}.`);
      setIsVerificationPending(true);
      setError('');
    } catch (err) {
      setError(err instanceof TypeError ? t('offline') : err.message);
    }
    setIsLoading(false);
  };

  const handleVerifyRegistration = async (event) => {
    event.preventDefault();
    const pending = pendingRegistrationRef.current;
    if (!pending?.identifier) {
      setError('Não existe nenhum registo pendente.');
      return;
    }
    if (!verificationCode.trim()) {
      setError('Introduz o código enviado para o email.');
      return;
    }

    setIsVerifyingCode(true);
    setError('');

    try {
      const res = await fetch(`${API_URL}/register/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: pending.identifier,
          code: verificationCode.trim(),
          hash: pending.masterHash,
        }),
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.error || 'Não foi possível confirmar o email.');
      }

      const data = await res.json();
      const verifiedUserId = data.userId || data.user?.id || null;
      const nextCategories = normalizeCategories((Array.isArray(data.categories) && data.categories.length > 0) ? data.categories : DEFAULT_CATEGORIES);
      const nextPasswords = pruneExpiredTrashEntries(Array.isArray(data.passwords) ? data.passwords : []);
      const nextCards = pruneExpiredTrashEntries(Array.isArray(data.cards) ? data.cards : []);

      adoptSyncBase(data.revision, { categories: nextCategories, passwords: nextPasswords, cards: nextCards }, data.webauthnCredentials || []);
      setCategories(nextCategories);
      setPasswords(nextPasswords);
      setCards(nextCards);
      setMasterHash(pending.masterHash);
      setVaultSalt(pending.vaultSalt);
      setVaultVersion(2);
      setVaultKey(pending.vaultKey);
      setVaultKeyRaw(pending.vaultKeyRaw);
      setVaultKeyWrapMaster(pending.vaultKeyWrapMaster);
      setPasskeyCredentials(data.webauthnCredentials || []);
      setHasPasskeys(false);
      setNativeBiometricsEnabled(false);
      setUserId(verifiedUserId);
      setIdentifier(pending.identifier);
      sessionStorage.setItem('pv_auth_identifier', pending.identifier);
      setPersistedAuthIdentifier(pending.identifier);
      if (verifiedUserId) {
        sessionStorage.setItem('pv_user_id', verifiedUserId);
      }
      sessionStorage.setItem('pv_master_hash', pending.masterHash);
      sessionStorage.setItem('pv_vault_salt', pending.vaultSalt);
      setIsLocked(false);
      resetPendingRegistration();
      setPwd('');
      setConfirmPwd('');
    } catch (err) {
      setError(err instanceof TypeError ? t('offline') : err.message);
    } finally {
      setIsVerifyingCode(false);
    }
  };

  const handleResendCode = async () => {
    const pending = pendingRegistrationRef.current;
    if (!pending?.identifier) return;
    setIsResendingCode(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/register/resend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: pending.identifier }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.error || 'Não foi possível reenviar o código.');
      }
      setVerificationMessage(`Enviámos um novo código para ${pending.identifier}.`);
    } catch (err) {
      setError(err instanceof TypeError ? t('offline') : err.message);
    } finally {
      setIsResendingCode(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const normalizedIdentifier = identifier.trim() || 'admin';
      let vaultStatus = null;
      if (normalizedIdentifier !== 'admin') {
        const statusRes = await fetch(`${API_URL}/status?identifier=${encodeURIComponent(normalizedIdentifier)}`);
        if (statusRes.ok) {
          vaultStatus = await statusRes.json();
          if (vaultStatus.user?.id) {
            setUserId(vaultStatus.user.id);
            sessionStorage.setItem('pv_user_id', vaultStatus.user.id);
          }
          if (vaultStatus.user?.email || vaultStatus.user?.username) {
            const resolvedIdentifier = vaultStatus.user.email || vaultStatus.user.username || normalizedIdentifier;
            setIdentifier(resolvedIdentifier);
            sessionStorage.setItem('pv_auth_identifier', resolvedIdentifier);
            setPersistedAuthIdentifier(resolvedIdentifier);
          }
          if (vaultStatus.vaultVersion) {
            setVaultVersion(vaultStatus.vaultVersion);
          }
          if (vaultStatus.vaultSalt) {
            setVaultSalt(vaultStatus.vaultSalt);
            sessionStorage.setItem('pv_vault_salt', vaultStatus.vaultSalt);
          }
        }
      }
      assertServerIsCurrent(vaultStatus);
      let activeSalt = vaultStatus?.vaultSalt || null;
      if (!activeSalt && normalizedIdentifier !== 'admin') {
        throw new Error('Não foi possível obter a salt do cofre. Atualiza a sessão e tenta novamente.');
      }
      if (!activeSalt && normalizedIdentifier === 'admin') {
        activeSalt = vaultSalt || sessionStorage.getItem('pv_vault_salt') || null;
      }
      const material = activeSalt ? await deriveVaultMaterial(pwd, activeSalt) : null;
      const h = activeSalt ? material.verifier : await legacyHash(pwd);

      const res = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: normalizedIdentifier, hash: h })
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.error || t('invalidPassword'));
      }

      const data = await res.json();
      if (data?.user?.id) {
        setUserId(data.user.id);
        sessionStorage.setItem('pv_user_id', data.user.id);
      }
      setIdentifier(normalizedIdentifier);
      sessionStorage.setItem('pv_auth_identifier', normalizedIdentifier);
      setPersistedAuthIdentifier(normalizedIdentifier);
      const nextPasskeys = data.webauthnCredentials || [];
      const isModernVault = Number(data.vaultVersion || 1) >= 2 && !!data.vaultKeyWrapMaster;

      if (isModernVault && material) {
        const wrappedVaultKey = data.vaultKeyWrapMaster;
        const decryptedVaultKeyRaw = await decryptVaultObject(wrappedVaultKey, material.key);
        const vaultKeyMaterial = await importVaultKeyMaterial(decryptedVaultKeyRaw);
        await loadVaultData(h, vaultKeyMaterial.key, decryptedVaultKeyRaw, data.user || null);
        setVaultVersion(data.vaultVersion || 2);
        setPasskeyCredentials(nextPasskeys);
        setHasPasskeys(nextPasskeys.some((credential) => credential.wrappedVaultKey && credential.wrappedMasterHash) || nativeBiometricsEnabled);
      } else {
        const migrationSalt = generateVaultSalt();
        const migrationMaterial = await deriveVaultMaterial(pwd, migrationSalt);
        const vaultKeyMaterial = await generateVaultKeyMaterial();
        const vaultKeyWrapMaster = await encryptVaultObject(vaultKeyMaterial.rawBase64, migrationMaterial.key);
        const encryptedPasswords = await encryptVaultArray(data.passwords || [], vaultKeyMaterial.key);
        const encryptedCards = await encryptVaultArray(data.cards || [], vaultKeyMaterial.key);

        const migrateRes = await fetch(`${API_URL}/migrate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            oldHash: h,
            newHash: migrationMaterial.verifier,
            salt: migrationSalt,
            categories: normalizeCategories((Array.isArray(data.categories) && data.categories.length > 0) ? data.categories : DEFAULT_CATEGORIES),
            passwords: encryptedPasswords,
            cards: encryptedCards,
            vaultKeyWrapMaster,
          })
        });

        if (!migrateRes.ok) {
          const payload = await migrateRes.json().catch(() => ({}));
          throw new Error(payload?.error || 'Falha ao migrar o cofre para o modo encriptado.');
        }

        const migrated = await migrateRes.json().catch(() => ({}));
        adoptSyncBase(migrated.revision, {
          categories: normalizeCategories((Array.isArray(data.categories) && data.categories.length > 0) ? data.categories : DEFAULT_CATEGORIES),
          passwords: data.passwords || [],
          cards: data.cards || [],
        }, nextPasskeys);
        setCategories(normalizeCategories((Array.isArray(data.categories) && data.categories.length > 0) ? data.categories : DEFAULT_CATEGORIES));
        setPasswords(pruneExpiredTrashEntries(data.passwords || []));
        setCards(pruneExpiredTrashEntries(data.cards || []));
        setMasterHash(migrationMaterial.verifier);
        setVaultSalt(migrationSalt);
        setVaultVersion(2);
        setVaultKey(vaultKeyMaterial.key);
        setVaultKeyRaw(vaultKeyMaterial.rawBase64);
        setVaultKeyWrapMaster(vaultKeyWrapMaster);
        if (data?.user?.id) {
          setUserId(data.user.id);
        }
        setPasskeyCredentials(nextPasskeys);
        setHasPasskeys(nextPasskeys.some((credential) => credential.wrappedVaultKey && credential.wrappedMasterHash) || nativeBiometricsEnabled);
        sessionStorage.setItem('pv_master_hash', migrationMaterial.verifier);
        sessionStorage.setItem('pv_vault_salt', migrationSalt);
        setError('');
        setIsLocked(false);
      }
    } catch (err) {
      setError(err instanceof TypeError ? t('offline') : err.message);
    }
    setIsLoading(false);
  };

  const handleBiometricLogin = async () => {
    setIsBiometricLoading(true);
    try {
      if (IS_ANDROID_NATIVE) {
        const stored = await readAndroidBiometricVault(getVaultStorageScope(userId, identifier));
        if (!stored?.masterHash || !stored?.vaultKeyRaw) {
          throw new Error('A biometria não está registada neste dispositivo.');
        }

        await authenticateAndroidBiometrics('Autentica-te para abrir o cofre.');
        const vaultKeyMaterial = await importVaultKeyMaterial(stored.vaultKeyRaw);
        if (stored.userId) {
          setUserId(stored.userId);
          sessionStorage.setItem('pv_user_id', stored.userId);
        }
        if (stored.identifier) {
          setIdentifier(stored.identifier);
          sessionStorage.setItem('pv_auth_identifier', stored.identifier);
          setPersistedAuthIdentifier(stored.identifier);
        }
        await loadVaultData(stored.masterHash, vaultKeyMaterial.key, stored.vaultKeyRaw, stored.userId ? { id: stored.userId } : null);
        setNativeBiometricsEnabled(true);
        setHasPasskeys(true);
        return;
      }

      const optionsRes = await fetch(`${API_URL}/passkeys/login/options`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userId || 'admin_vault', identifier }),
      });

      if (!optionsRes.ok) {
        const payload = await optionsRes.json().catch(() => ({}));
        throw new Error(payload?.error || 'Biometria não configurada.');
      }

      const payload = await optionsRes.json();
      const credentials = payload.credentials || [];
      const mergedCredentials = mergePasskeyCredentialLists(credentials, passkeyCredentials);
      const options = {
        ...payload.options,
        extensions: {
          ...(payload.options?.extensions || {}),
          ...(buildPrfExtensionsForCredentials(mergedCredentials) || {}),
        },
      };

      const authenticationResponse = await startAuthentication({ optionsJSON: options });
      const credential = mergedCredentials.find((item) => item.id === authenticationResponse.id);
      const prfSeed = authenticationResponse.clientExtensionResults?.prf?.results?.first;

      if (!credential) {
        throw new Error('A credencial biométrica não foi reconhecida.');
      }
      if (!prfSeed) {
        throw new Error('Este passkey não devolveu o PRF necessário para desbloquear o cofre.');
      }

      const verifyRes = await fetch(`${API_URL}/passkeys/login/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: userId || 'admin_vault',
          identifier,
          response: authenticationResponse,
        })
      });

      if (!verifyRes.ok) {
        const payload = await verifyRes.json().catch(() => ({}));
        throw new Error(payload?.error || 'Falha ao validar a biometria.');
      }

      // The server hands over the encrypted keys only after checking the passkey.
      const { credential: proven } = await verifyRes.json();
      if (!proven?.wrappedVaultKey || !proven?.wrappedMasterHash) {
        throw new Error('Este passkey ainda não foi finalizado para desbloquear o cofre.');
      }
      const prfKey = await importPasskeyDerivedKey(prfSeed);
      const vaultKeyRaw = await decryptVaultObject(proven.wrappedVaultKey, prfKey);
      const vaultKeyMaterial = await importVaultKeyMaterial(vaultKeyRaw);
      const masterHashValue = await decryptVaultObject(proven.wrappedMasterHash, vaultKeyMaterial.key);

      await loadVaultData(masterHashValue, vaultKeyMaterial.key, vaultKeyRaw);
      setHasPasskeys(true);
    } catch (err) {
      setError(err.message || 'Não foi possível iniciar o login biométrico.');
    } finally {
      setIsBiometricLoading(false);
    }
  };

  const canUseBiometrics = !isSetupState && (IS_ANDROID_NATIVE ? nativeBiometricsEnabled : (hasPasskeys && isKnownAccount));
  const isReturning = !isSetupState && isKnownAccount;
  const isBusy = isLoading || isBiometricLoading || isVerifyingCode;
  const step = isSetupState ? (isVerificationPending ? 'verify' : 'create') : (isReturning ? 'unlock' : 'signIn');
  const title = { verify: t('verifyTitle'), create: t('createTitle'), unlock: t('welcomeBack'), signIn: t('signInTitle') }[step];

  // With a keyboard at hand start on the password; on a phone it would cover the biometric button.
  useEffect(() => {
    if (!isLoading && step === 'unlock' && !canUseBiometrics && window.matchMedia('(pointer: fine)').matches) pwdInputRef.current?.focus();
  }, [isLoading, step, canUseBiometrics]);

  const switchMode = (setup) => {
    setIsSetupState(setup);
    resetPendingRegistration();
    setConfirmPwd('');
    setError('');
  };

  const switchAccount = () => {
    setIsKnownAccount(false);
    setIdentifier('');
    setPwd('');
    setError('');
  };

  const submitLabel = isLoading
    ? (pwd ? t(isSetupState ? 'creating' : 'opening') : t('connecting'))
    : t(isSetupState ? 'createVault' : 'unlockVault');
  const spinner = <Loader2 size={20} className="animate-spin motion-reduce:animate-none" />;
  const buttonClass = 'flex h-14 w-full items-center justify-center gap-2.5 rounded-[18px] text-[17px] font-bold disabled:cursor-not-allowed disabled:opacity-60';

  const errorNotice = error && (
    <p role="alert" className="flex items-start gap-2.5 rounded-[16px] bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] px-4 py-3 text-[15px] font-medium text-[var(--text)]">
      <AlertTriangle size={19} className="mt-0.5 shrink-0 text-[var(--danger)]" /> {error}
    </p>
  );

  const passwordEye = <EyeToggle shown={showPwd} onToggle={() => setShowPwd((value) => !value)} />;

  return (
    <div className="flex h-[100dvh] flex-col overflow-y-auto overscroll-contain bg-[var(--bg)] text-[var(--text)] md:flex-row">
      <div className="pv-auth-hero relative flex min-h-[210px] flex-1 items-center justify-center overflow-hidden pb-8 pt-[env(safe-area-inset-top,0px)] md:min-h-full md:pb-0">
        <span className="absolute left-6 top-[calc(1.25rem+env(safe-area-inset-top,0px))] font-display text-xl font-extrabold tracking-tight text-[var(--on-primary)] md:left-9 md:top-8 md:text-2xl">PassVault</span>
        <div className="relative flex h-[min(74%,250px)] min-h-[150px] items-center justify-center md:h-[min(52%,420px)]">
          <svg aria-hidden="true" viewBox="0 0 200 200" fill="none" stroke="currentColor" className={`pv-auth-dial absolute left-1/2 top-1/2 h-[162%] w-auto max-w-none text-[var(--on-primary)] ${isBusy ? 'is-turning' : ''}`}>
            <circle cx="100" cy="100" r="58" strokeWidth="0.7" opacity="0.2" />
            <circle cx="100" cy="100" r="74" strokeWidth="7" strokeDasharray="1.1 6.649" opacity="0.32" />
            <circle cx="100" cy="100" r="74" strokeWidth="11" strokeDasharray="1.8 36.945" opacity="0.5" />
            <circle cx="100" cy="100" r="92" strokeWidth="0.7" opacity="0.18" />
          </svg>
          <img src={vaultLock} alt="" className="relative h-full w-auto drop-shadow-[0_18px_20px_rgba(60,15,0,0.38)]" />
        </div>
      </div>

      <div className="relative z-10 -mt-7 shrink-0 rounded-t-[32px] bg-[var(--bg)] px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-7 md:mt-0 md:flex md:w-[min(50%,560px)] md:items-center md:overflow-y-auto md:rounded-none md:px-12 md:py-10">
        <div className="mx-auto w-full max-w-md md:my-auto">
          <h1 className="font-display text-[30px] font-extrabold leading-tight tracking-tight md:text-4xl">{title}</h1>

          {step === 'verify' ? (
            <form onSubmit={handleVerifyRegistration} className="mt-2 space-y-4">
              <p className="text-base text-[var(--text-muted)]">{verificationMessage}</p>
              <div className={FORM_GROUP}>
                <FormField label={t('verifyCode')}>
                  <input
                    className="mt-1 block w-full min-w-0 bg-transparent font-mono text-[30px] font-semibold leading-tight tracking-[0.3em] text-[var(--text)] outline-none placeholder:text-[color-mix(in_srgb,var(--text)_22%,transparent)]"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    autoFocus
                    disabled={isVerifyingCode || isResendingCode}
                  />
                </FormField>
              </div>
              {errorNotice}
              <button type="submit" disabled={isVerifyingCode || isResendingCode || verificationCode.length < 6} className={`pv-primary text-[var(--on-primary)] ${buttonClass}`}>
                {isVerifyingCode ? spinner : <Check size={20} />} {isVerifyingCode ? t('confirming') : t('verifyConfirm')}
              </button>
              <div className="flex gap-2.5">
                <button type="button" onClick={() => { resetPendingRegistration(); setError(''); }} disabled={isVerifyingCode || isResendingCode} className="pv-key h-12 flex-1 rounded-2xl font-semibold disabled:opacity-60">{t('verifyChangeEmail')}</button>
                <button type="button" onClick={handleResendCode} disabled={isVerifyingCode || isResendingCode} className="pv-key h-12 flex-1 rounded-2xl font-semibold disabled:opacity-60">{isResendingCode ? t('resending') : t('verifyResend')}</button>
              </div>
            </form>
          ) : (
            <>
              {isReturning ? (
                <div className="mt-1 flex min-h-11 items-center gap-2 text-base">
                  <span className="min-w-0 truncate text-[var(--text-muted)]">{identifier}</span>
                  <button type="button" onClick={switchAccount} disabled={isBusy} className="h-11 shrink-0 rounded-xl px-2 font-semibold text-[var(--text)] underline decoration-[var(--primary)] decoration-2 underline-offset-4">{t('switchAccount')}</button>
                </div>
              ) : (
                <div role="group" className="pv-well mt-4 grid grid-cols-2 gap-1 rounded-[18px] p-1">
                  {[false, true].map((setup) => (
                    <button key={String(setup)} type="button" aria-pressed={isSetupState === setup} onClick={() => switchMode(setup)} disabled={isBusy} className={`h-11 rounded-[14px] text-[15px] font-semibold transition-colors ${isSetupState === setup ? 'pv-key text-[var(--text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`}>
                      {setup ? t('signUp') : t('signIn')}
                    </button>
                  ))}
                </div>
              )}

              {canUseBiometrics && (
                <>
                  <button type="button" onClick={handleBiometricLogin} disabled={isBusy} className={`pv-primary mt-4 text-[var(--on-primary)] ${buttonClass}`}>
                    {isBiometricLoading ? spinner : <Fingerprint size={24} />} {isBiometricLoading ? t('opening') : t('loginWithBiometrics')}
                  </button>
                  <p className="mt-4 text-center text-sm text-[var(--text-muted)]">{t('orPassword')}</p>
                </>
              )}

              <form onSubmit={isSetupState ? handleSetup : handleLogin} className="mt-4 space-y-4">
                <div className={FORM_GROUP}>
                  {!isReturning && (
                    <FormField label={t('accountIdentifier')}>
                      <input
                        className={FORM_INPUT}
                        type="text"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        required
                        name="passvault-login-identifier"
                        placeholder="nome@exemplo.com"
                        autoComplete="new-password"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        inputMode="email"
                        disabled={isLoading}
                      />
                    </FormField>
                  )}
                  <FormField label={t('masterPassword')} action={passwordEye}>
                    <input ref={pwdInputRef} className={`${FORM_INPUT} ${showPwd ? 'font-mono' : ''}`} type={showPwd ? 'text' : 'password'} value={pwd} onChange={(e) => setPwd(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} required disabled={isLoading} />
                  </FormField>
                  {isSetupState && pwd && <div className="px-4 py-3.5"><StrengthMeter password={pwd} /></div>}
                  {isSetupState && (
                    <FormField label={t('confirmMasterPassword')} action={confirmPwd && confirmPwd === pwd ? <Check size={20} aria-label={t('passwordsMatch')} className="mr-3 shrink-0 text-[#46b97a]" /> : null}>
                      <input className={`${FORM_INPUT} ${showPwd ? 'font-mono' : ''}`} type={showPwd ? 'text' : 'password'} value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} required disabled={isLoading} />
                    </FormField>
                  )}
                </div>

                {isSetupState && (
                  <p className="flex items-start gap-2.5 px-1 text-[15px] text-[var(--text-muted)]">
                    <Key size={18} className="mt-0.5 shrink-0 text-[var(--primary)]" /> {t('createWarning')}
                  </p>
                )}
                {errorNotice}

                <button type="submit" disabled={isBusy} className={`${canUseBiometrics ? 'pv-key text-[var(--text)]' : 'pv-primary text-[var(--on-primary)]'} ${buttonClass}`}>
                  {isLoading ? spinner : (isSetupState ? <Shield size={20} /> : <Unlock size={20} />)} {submitLabel}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// Groups the entries whose password should be changed. Entries without a password are ignored.
const getVaultHealth = (items) => {
  const withPassword = items.filter((item) => item.password);
  const uses = new Map();
  withPassword.forEach((item) => uses.set(item.password, (uses.get(item.password) || 0) + 1));
  const groups = { repeated: [], weak: [], medium: [], strong: [] };
  withPassword.forEach((item) => {
    groups[uses.get(item.password) > 1 ? 'repeated' : checkPasswordStrength(item.password).label].push(item);
  });
  return { ...groups, total: withPassword.length };
};

// Realistic 3D icons of the bars and the home page (Microsoft Fluent Emoji, MIT).
const BAR_ICONS = { dashboard: iconHome, passwords: iconKey, cards: iconCard, generator: iconWand, settings: iconGear, lock: iconLock, search: iconSearch, safe: iconShield };
const BarIcon = ({ name, size = 28, dim = false }) => (
  <img src={BAR_ICONS[name]} width={size} height={size} alt="" draggable={false} className={`pv-bar-icon max-w-none shrink-0 ${dim ? 'is-dim' : ''} ${name === 'cards' ? 'is-wide' : ''} ${name === 'generator' ? 'is-lit' : ''}`} />
);

const SearchBox = ({ value, onChange, placeholder, className = '' }) => {
  const inputRef = useRef(null);
  return (
    <label className={`pv-search flex h-[54px] cursor-text items-center gap-3 rounded-[20px] pl-3.5 pr-1.5 ${className}`}>
      <BarIcon name="search" size={30} />
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        className="h-full w-full min-w-0 bg-transparent text-base font-semibold text-[#14232b] caret-[var(--primary)] outline-none placeholder:font-semibold placeholder:text-[#4d616b]"
      />
      {value && (
        <button type="button" onClick={(event) => { event.preventDefault(); onChange(''); inputRef.current?.focus(); }} aria-label="Limpar pesquisa" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[#4d616b] transition-colors hover:text-[#14232b]">
          <X size={20} strokeWidth={2.5} />
        </button>
      )}
    </label>
  );
};

const FavoriteTile = ({ item, onOpen }) => {
  const { categories, copyToClipboard, markUsed } = useContext(AppContext);
  const tone = getCategoryTone(categories, item.category);
  return (
    <div className="relative h-[124px] min-w-0 rounded-[22px] text-white md:h-[148px]" style={tileStyle(tone)}>
      <TileOrb tone={tone} />
      <button type="button" onClick={onOpen} className="absolute inset-0 flex flex-col justify-between rounded-[22px] p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] md:p-4">
        <EntryIcon url={item.url} icon={item.icon} title={item.title} />
        <span className="block w-full min-w-0">
          <span className="block truncate font-display text-base font-bold leading-tight md:text-lg">{item.title}</span>
          <span className="block truncate text-xs text-white/90 md:text-sm">{item.username || '—'}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => { markUsed(item.id); copyToClipboard(item.password); }}
        className="absolute right-0.5 top-1 flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/15 md:right-2 md:top-2"
        title="Copiar password"
        aria-label={`Copiar password de ${item.title}`}
      >
        <Copy size={18} />
      </button>
    </div>
  );
};

// "há 5 min", "ontem"... in the app's language.
const formatTimeAgo = (at, lang) => {
  if (!at) return '';
  const minutes = Math.round((Date.now() - at) / 60000);
  if (minutes < 1) return { pt: 'agora', en: 'now', es: 'ahora' }[lang] || 'agora';
  const format = new Intl.RelativeTimeFormat(lang === 'pt' ? 'pt-PT' : lang, { numeric: 'auto', style: 'short' });
  if (minutes < 60) return format.format(-minutes, 'minute');
  if (minutes < 1440) return format.format(-Math.round(minutes / 60), 'hour');
  return format.format(-Math.round(minutes / 1440), 'day');
};

const RecentRow = ({ item, at, onOpen }) => {
  const { categories, copyToClipboard, markUsed, lang } = useContext(AppContext);
  return (
    <div className="flex items-center gap-2 py-1 pl-3.5 pr-2.5 transition-colors hover:bg-[color-mix(in_srgb,var(--text)_4%,transparent)]">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3.5 py-2 text-left">
        <EntryIcon url={item.url} icon={item.icon} title={item.title} tone={getCategoryTone(categories, item.category)} className="h-12 w-12 rounded-[13px]" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-base font-bold text-[var(--text)]">{item.title}</span>
            <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[var(--text-muted)]">{formatTimeAgo(at, lang)}</span>
          </span>
          <span className="block truncate text-sm text-[var(--text-muted)]">{item.username || '—'}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => { markUsed(item.id); copyToClipboard(item.password); }}
        className="pv-key flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] text-[var(--text)]"
        title="Copiar password"
        aria-label={`Copiar password de ${item.title}`}
      >
        <Copy size={18} />
      </button>
    </div>
  );
};

// Plus sign with volume: a lit face over a darker side in the button's colour.
const PLUS_SHAPE = 'M9.4 4.6a2.6 2.6 0 0 1 5.2 0v4.8h4.8a2.6 2.6 0 0 1 0 5.2h-4.8v4.8a2.6 2.6 0 0 1-5.2 0v-4.8H4.6a2.6 2.6 0 0 1 0-5.2h4.8z';
const PlusSolid = ({ id }) => (
  <svg viewBox="0 0 24 27" aria-hidden="true" className="pv-plus h-[27px] w-[23px] shrink-0 sm:h-[34px] sm:w-[30px]">
    <defs>
      <linearGradient id={`plus-${id}`} x1="0" y1="0" x2="0.35" y2="1">
        <stop offset="0.1" stopColor="#ffffff" />
        <stop offset="1" className="pv-plus-low" />
      </linearGradient>
    </defs>
    <path d={PLUS_SHAPE} transform="translate(0 2.6)" className="pv-plus-side" />
    <path d={PLUS_SHAPE} transform="translate(0 1.3)" className="pv-plus-side" />
    <path d={PLUS_SHAPE} fill={`url(#plus-${id})`} />
    <path d="M10.7 9.2V4.7a1.3 1.3 0 0 1 1.3-1.3M4.8 10.7h4.6" fill="none" stroke="#ffffff" strokeWidth="0.9" strokeLinecap="round" />
  </svg>
);

const Dashboard = () => {
  const { passwords, setPasswords, cards, setActiveTab, setQuickEdit, setQuickCreate, t, globalSearch, recentUses, markUsed, registerScreenBackHandler } = useContext(AppContext);
  const [detailId, setDetailId] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const globalTerms = useMemo(() => splitSearchTerms(globalSearch), [globalSearch]);
  const activePasswords = useMemo(() => passwords.filter((item) => !isTrashedVaultEntry(item)), [passwords]);
  const activeCards = useMemo(() => cards.filter((item) => !isTrashedVaultEntry(item)), [cards]);
  const detailItem = detailId ? activePasswords.find((item) => item.id === detailId) : null;

  const favorites = useMemo(() => (
    activePasswords.filter((item) => item.favorite && matchesSearchTerms(passwordSearchFields(item), globalTerms))
  ), [activePasswords, globalTerms]);

  const recent = useMemo(() => (
    recentUses
      .map((use) => ({ item: activePasswords.find((item) => item.id === use.id), at: use.at }))
      .filter(({ item }) => item && !item.favorite && matchesSearchTerms(passwordSearchFields(item), globalTerms))
      .slice(0, 4)
  ), [recentUses, activePasswords, globalTerms]);

  useEffect(() => registerScreenBackHandler(() => {
    if (detailId) {
      setDetailId(null);
      return true;
    }
    if (reviewOpen) {
      setReviewOpen(false);
      return true;
    }
    return false;
  }), [registerScreenBackHandler, detailId, reviewOpen]);

  const openDetail = (item) => {
    markUsed(item.id);
    setDetailId(item.id);
  };

  const handleDelete = (item) => {
    if (!window.confirm(t('confirmDelete'))) return;
    setDetailId(null);
    setPasswords((prev) => prev.map((p) => (p.id === item.id ? { ...p, deletedAt: Date.now() } : p)));
  };

  const stats = [
    { tab: 'passwords', label: t('passwords'), count: activePasswords.length, fill: '#1a64e8' },
    { tab: 'cards', label: t('cards'), count: activeCards.length, fill: '#cf2478' },
  ];
  const health = useMemo(() => getVaultHealth(activePasswords), [activePasswords]);
  const strongCount = health.strong.length;
  const reviewCount = health.total - strongCount;
  const reviewGroups = [
    { title: t('reviewRepeated'), items: health.repeated },
    { title: t('reviewWeak'), items: health.weak },
    { title: t('reviewMedium'), items: health.medium },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-7">
      <h1 className="sr-only">{t('dashboard')}</h1>

      <section aria-label={t('vaultTitle')} className="grid grid-cols-[1.45fr_1fr] grid-rows-2 gap-3 md:grid-cols-[1.9fr_1fr] md:gap-4">
        <div
          className="pv-hero relative row-span-2 flex min-h-[252px] flex-col justify-between overflow-hidden rounded-[28px] p-[18px] pt-3 text-[var(--on-primary)] md:min-h-[272px] md:p-8 md:pt-6"
          style={{ background: 'linear-gradient(140deg, var(--hero-from), var(--primary) 48%, var(--hero-to))' }}
        >
          <img src={vaultLock} alt="" draggable={false} className="h-[104px] w-auto rotate-[8deg] self-end drop-shadow-[0_8px_9px_rgba(60,15,0,0.35)] lg:absolute lg:right-12 lg:top-1/2 lg:h-[190px] lg:-translate-y-1/2" />
          <div className="md:mt-auto">
            {health.total === 0 ? (
              <p className="text-base font-semibold leading-snug lg:max-w-[50%] lg:text-xl">{t('vaultEmpty')}</p>
            ) : (
              <>
                <p className="font-display font-extrabold leading-none tracking-tight">
                  <span className="text-[44px] md:text-[76px]">{strongCount}</span>
                  <span className="ml-1.5 whitespace-nowrap text-[19px] md:text-2xl">{t('vaultOf')} {health.total}</span>
                </p>
                <p className="mt-0.5 text-[15px] font-semibold leading-snug md:text-lg">{t('strongPasswords')}</p>
                {reviewCount > 0 ? (
                  <button type="button" onClick={() => setReviewOpen(true)} className="mt-3 inline-flex h-11 items-center gap-1 whitespace-nowrap rounded-full bg-[var(--on-primary)] pl-4 pr-3 text-sm font-bold text-[var(--primary)] transition-opacity hover:opacity-90">
                    {t('vaultReview')} {reviewCount} <ChevronRight size={17} />
                  </button>
                ) : (
                  <p className="mt-3 flex min-h-[44px] items-center gap-1.5 text-sm font-bold leading-tight"><BarIcon name="safe" size={28} /> {t('vaultAllGood')}</p>
                )}
              </>
            )}
          </div>
        </div>

        {stats.map((stat) => (
          <button key={stat.tab} type="button" onClick={() => setActiveTab(stat.tab)} style={{ '--tone-fill': stat.fill }} className="pv-tint pv-on-tone pv-press relative flex min-w-0 flex-col justify-end overflow-hidden rounded-[24px] p-3.5 text-left text-[var(--text)] md:p-5">
            <span className="absolute right-3.5 top-3 flex h-11 w-11 items-center justify-center md:right-5 md:top-4"><BarIcon name={stat.tab} size={stat.tab === 'cards' ? 36 : 44} /></span>
            <span className="font-display text-[28px] font-extrabold leading-[1.05]">{stat.count}</span>
            <span className="truncate text-[15px] font-semibold">{stat.label}</span>
          </button>
        ))}
      </section>

      <section aria-label={t('quickActions')} className="grid grid-cols-2 gap-3 md:gap-4">
        {[
          { kind: 'password', icon: 'passwords', label: t('addPassword'), fill: '#8744f2' },
          { kind: 'card', icon: 'cards', label: t('addCard'), fill: '#1fd0b3' },
        ].map((action) => {
          const [first, ...rest] = action.label.split(' ');
          return (
            <button key={action.kind} type="button" onClick={() => setQuickCreate(action.kind)} style={{ '--tone-fill': action.fill }} className="pv-tint pv-on-tone pv-press flex h-[76px] min-w-0 items-center gap-1.5 rounded-[24px] pl-2 pr-2 text-left min-[380px]:pl-2.5 min-[380px]:pr-2.5 sm:gap-3.5 sm:px-4">
              <span className="flex w-9 shrink-0 justify-center sm:w-11">
                <BarIcon name={action.icon} size={action.icon === 'cards' ? 28 : 36} />
              </span>
              <span className="min-w-0 flex-1 font-display text-[14px] font-extrabold leading-[1.25] tracking-tight text-[var(--text)] min-[380px]:text-[15px] sm:text-lg">
                <span className="block truncate sm:inline">{first}</span> <span className="block truncate sm:inline">{rest.join(' ')}</span>
              </span>
              <PlusSolid id={action.kind} />
            </button>
          );
        })}
      </section>

      {favorites.length > 0 && (
        <section className="min-w-0">
          <h2 className="mb-3 font-display text-xl font-extrabold tracking-tight">{t('favorites')}</h2>
          <div className={`grid gap-2.5 md:grid-cols-3 md:gap-4 xl:grid-cols-4 ${[1, 2, 4].includes(favorites.length) ? 'grid-cols-2' : 'grid-cols-3'}`}>
            {favorites.map((item) => <FavoriteTile key={item.id} item={item} onOpen={() => openDetail(item)} />)}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="min-w-0">
          <h2 className="mb-3 font-display text-xl font-extrabold tracking-tight">{t('recentlyUsed')}</h2>
          <div className="pv-panel divide-y divide-[color-mix(in_srgb,var(--text)_9%,transparent)] overflow-hidden rounded-[26px]">
            {recent.map(({ item, at }) => <RecentRow key={item.id} item={item} at={at} onOpen={() => openDetail(item)} />)}
          </div>
        </section>
      )}

      <Modal isOpen={reviewOpen} onClose={() => setReviewOpen(false)} title={t('reviewTitle')}>
        <div className="space-y-6">
          {reviewGroups.length === 0 && <p className="text-[var(--text-muted)]">{t('vaultAllGood')}</p>}
          {reviewGroups.map((group) => (
            <section key={group.title}>
              <h3 className="mb-1 text-[15px] font-semibold text-[var(--text-muted)]">{group.title} ({group.items.length})</h3>
              {group.items.map((item) => <EntryRow key={item.id} item={item} onOpen={() => openDetail(item)} />)}
            </section>
          ))}
        </div>
      </Modal>

      <Modal hero isOpen={!!detailItem} onClose={() => setDetailId(null)} title={detailItem?.title}>
        {detailItem && (
          <PasswordDetail
            key={detailItem.id}
            item={detailItem}
            closeSpace
            onEdit={() => { setDetailId(null); setQuickEdit({ type: 'password', item: detailItem }); }}
            onDelete={() => handleDelete(detailItem)}
          />
        )}
      </Modal>
    </div>
  );
};

const useMediaQuery = (query) => {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
};

// While another category closes above it, keeps this one where it is on the screen instead of sliding away.
const holdCategoryInPlace = (scroller, name) => {
  const category = document.getElementById(`category-${name}`);
  if (!scroller || !category) return;
  const top = category.getBoundingClientRect().top;
  const until = performance.now() + 420; // slightly longer than the .pv-cat-body transition
  const release = new AbortController();
  ['pointerdown', 'wheel', 'touchstart'].forEach((type) => scroller.addEventListener(type, () => release.abort(), { passive: true, signal: release.signal }));
  const follow = () => {
    if (release.signal.aborted) return;
    scroller.scrollTop += category.getBoundingClientRect().top - top;
    if (performance.now() < until) requestAnimationFrame(follow);
    else release.abort();
  };
  requestAnimationFrame(follow);
};

const PasswordManager = () => {
  const { passwords, setPasswords, cards, categories, setCategories, syncVault, t, showToast, globalSearch, registerScreenBackHandler, markUsed } = useContext(AppContext);
  const isWide = useMediaQuery('(min-width: 1024px)');
  // Set when another screen (import) or a new category should be brought into view.
  const [focusCategory, setFocusCategory] = useState(() => sessionStorage.getItem(PASSWORDS_PENDING_CATEGORY_KEY) || null);
  const [view, setView] = useState('categories'); // 'categories' | 'all' | 'favorites'
  const scrollerRef = useRef(null);
  const [openCategory, setOpenCategory] = useState(focusCategory); // only one at a time
  const [detailItem, setDetailItem] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);

  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('');
  const [editingCategory, setEditingCategory] = useState(null);
  const [folderMenu, setFolderMenu] = useState(null);

  useEffect(() => {
    if (!folderMenu) return undefined;
    const closeOnOutside = (event) => {
      if (!event.target.closest('[data-folder-actions="true"]')) setFolderMenu(null);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    return () => document.removeEventListener('pointerdown', closeOnOutside);
  }, [folderMenu]);

  const [form, setForm] = useState({ title: '', url: '', username: '', password: '', notes: '', category: 'Other', favorite: false });
  const globalTerms = useMemo(() => splitSearchTerms(globalSearch), [globalSearch]);
  const activePasswords = useMemo(() => passwords.filter((item) => !isTrashedVaultEntry(item)), [passwords]);

  useEffect(() => {
    if (!focusCategory) return;
    sessionStorage.removeItem(PASSWORDS_PENDING_CATEGORY_KEY);
    document.getElementById(`category-${focusCategory}`)?.scrollIntoView({ block: 'center' });
    holdCategoryInPlace(scrollerRef.current, focusCategory);
  }, [focusCategory]);

  const matches = useMemo(() => {
    const label = (item) => (item.title || item.username || '').trim();
    return activePasswords
      .filter((item) => matchesSearchTerms(passwordSearchFields(item), globalTerms))
      .sort((a, b) => label(a).localeCompare(label(b), undefined, { sensitivity: 'base' }));
  }, [activePasswords, globalTerms]);
  const groups = useMemo(() => {
    const known = sortCategoriesForDisplay(categories);
    const names = new Set(known.map((cat) => cat.name));
    return known
      .map((cat) => ({ cat, items: matches.filter((item) => (names.has(item.category) ? item.category : 'Other') === cat.name) }))
      .filter(({ items }) => items.length || !globalTerms.length);
  }, [categories, matches, globalTerms]);

  useEffect(() => registerScreenBackHandler(() => {
    if (detailItem) {
      setDetailItem(null);
      return true;
    }
    if (isModalOpen) {
      setIsModalOpen(false);
      return true;
    }
    if (isCatModalOpen) {
      setIsCatModalOpen(false);
      return true;
    }
    if (view !== 'categories') {
      setView('categories');
      return true;
    }
    if (openCategory) {
      setOpenCategory(null);
      return true;
    }
    return false;
  }), [registerScreenBackHandler, detailItem, isModalOpen, isCatModalOpen, view, openCategory]);


  const [pendingDelete, setPendingDelete] = useState(null);
  // null while the list is normal; a Set of ids while choosing several passwords.
  const [selectedIds, setSelectedIds] = useState(null);
  const confirmPendingDelete = () => {
    const ids = new Set(pendingDelete.map((item) => item.id));
    setPasswords((prev) => prev.map((p) => (ids.has(p.id) ? { ...p, deletedAt: Date.now() } : p)));
    setDetailItem((current) => (ids.has(current?.id) ? null : current));
    setPendingDelete(null);
    setSelectedIds(null);
  };

  const handleOpenModal = (item = null, category = 'Other') => {
    if (item) {
      setEditingItem(item);
      setForm(item);
    } else {
      setEditingItem(null);
      setForm({ title: '', url: '', username: '', password: '', notes: '', category, favorite: false });
    }
    setIsModalOpen(true);
  };

  const handleRemoveOtherDuplicates = async () => {
    const { removed } = dedupePasswordsByCategory(activePasswords, 'Other');
    if (!removed.length) {
      showToast(t('removeOtherDuplicatesNone'));
      return;
    }

    if (!window.confirm(`${t('removeOtherDuplicatesConfirm')} ${removed.length} ${t('items')}.`)) return;

    const removedIds = new Set(removed.map(r => r.id));
    const nextPasswords = passwords.filter(p => !removedIds.has(p.id));
    setPasswords(nextPasswords);
    setDetailItem(null);

    try {
      await persistVault(categories, nextPasswords);
      showToast(`${removed.length} ${t('items')} · ${t('removeOtherDuplicatesDone')}`);
    } catch (error) {
      setPasswords(passwords);
      showToast('Não foi possível gravar a limpeza de duplicados.');
      console.error(error);
    }
  };

  const persistVault = async (nextCategories, nextPasswords) => {
    return syncVault({ nextCategories, nextPasswords, nextCards: cards });
  };

  const openNewCategory = () => {
    setEditingCategory(null);
    setNewCatName('');
    setNewCatIcon('');
    setIsCatModalOpen(true);
  };

  const openEditCategory = (category) => {
    if (isSystemCategory(category.name)) return;
    setEditingCategory(category);
    setNewCatName(category.name);
    setNewCatIcon(category.icon || '');
    setIsCatModalOpen(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (editingItem) {
      setPasswords(prev => prev.map(p => p.id === editingItem.id ? { ...form, customFields: cleanCustomFields(form.customFields), id: p.id, date: Date.now() } : p));
    } else {
      setPasswords(prev => [{ ...form, customFields: cleanCustomFields(form.customFields), id: Date.now().toString(), date: Date.now() }, ...prev]);
    }
    setIsModalOpen(false);
  };

  const handleDelete = (id) => {
    if (window.confirm(t('confirmDelete'))) {
      setPasswords(prev => prev.map((p) => (p.id === id ? { ...p, deletedAt: Date.now() } : p)));
      setIsModalOpen(false);
    }
  };

  const handleAddCategory = (e) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) {
      setIsCatModalOpen(false);
      return;
    }

    // Picking the picture the name already gives is the same as leaving it automatic.
    const icon = newCatIcon && newCatIcon !== suggestCategoryIcon(trimmed) ? newCatIcon : undefined;

    if (editingCategory) {
      if (editingCategory.name === trimmed && editingCategory.icon === icon) {
        setIsCatModalOpen(false);
        setEditingCategory(null);
        setNewCatName('');
        return;
      }
      if (categories.some(cat => cat.name !== editingCategory.name && cat.name.toLowerCase() === trimmed.toLowerCase())) {
        showToast('Já existe uma pasta com esse nome.');
        return;
      }
      const nextCategories = normalizeCategories(categories.map(cat => {
        if (cat.name !== editingCategory.name) return cat;
        return { ...cat, name: trimmed, icon };
      }));
      setCategories(nextCategories);
      setPasswords(prev => prev.map(p => p.category === editingCategory.name ? { ...p, category: trimmed } : p));
      setOpenCategory((current) => (current === editingCategory.name ? trimmed : current));
      const nextPasswords = passwords.map(p => p.category === editingCategory.name ? { ...p, category: trimmed } : p);
      persistVault(nextCategories, nextPasswords).catch(error => {
        showToast('Não foi possível gravar a alteração da pasta.');
        console.error(error);
      });
    } else if (!categories.some(cat => cat.name.toLowerCase() === trimmed.toLowerCase())) {
      const nextOrder = lowestFreeOrder(categories.filter((cat) => !isSystemCategory(cat.name)).map((cat) => cat.order));
      const nextCategories = normalizeCategories([...categories, { name: trimmed, order: nextOrder, icon }]);
      setCategories(nextCategories);
      setView('categories');
      setFocusCategory(trimmed);
      setOpenCategory(trimmed);
      persistVault(nextCategories, passwords).catch(error => {
        showToast('Não foi possível gravar a nova pasta.');
        console.error(error);
      });
    }
    setIsCatModalOpen(false);
    setNewCatName('');
    setEditingCategory(null);
  };

  const handleDeleteCategory = async (categoryName) => {
    if (isSystemCategory(categoryName)) {
      showToast('A pasta Other é de sistema e não pode ser apagada.');
      return;
    }
    if (categories.length <= 1) {
      showToast('Precisas de manter pelo menos uma pasta.');
      return;
    }
    const fallbackCategory = 'Other'; // always present, see normalizeCategories
    if (!window.confirm(`Apagar a pasta "${categoryName}"? As passwords serão movidas para "${fallbackCategory}".`)) return;

    const nextPasswords = passwords.map(p => p.category === categoryName ? { ...p, category: fallbackCategory } : p);
    const nextCategories = normalizeCategories(categories.filter(cat => cat.name !== categoryName));

    setPasswords(nextPasswords);
    setCategories(nextCategories);

    try {
      await persistVault(nextCategories, nextPasswords);
      showToast(`Pasta "${categoryName}" apagada.`);
    } catch (error) {
      setPasswords(passwords);
      setCategories(categories);
      showToast('Não foi possível gravar a alteração da pasta.');
      console.error(error);
    }
  };

  const shown = view === 'favorites' ? matches.filter((item) => item.favorite) : matches;
  const openItem = detailItem ? activePasswords.find((item) => item.id === detailItem.id) || null : null;
  const panelItem = openItem || (view === 'categories' ? null : shown[0]) || null;
  const toggleCategory = (name) => {
    if (openCategory && openCategory !== name) holdCategoryInPlace(scrollerRef.current, name);
    setOpenCategory(openCategory === name ? null : name);
  };
  const openDetail = (item) => {
    markUsed(item.id);
    setDetailItem(item);
  };
  const editFromDetail = (item) => {
    setDetailItem(null);
    handleOpenModal(item);
  };
  const deleteFromDetail = (item) => {
    setDetailItem(null);
    handleDelete(item.id);
  };

  const renderRows = (items, onDelete) => (
    <div className="divide-y divide-[color-mix(in_srgb,var(--text)_9%,transparent)]">
      {items.map((item) => <div key={item.id} className="py-0.5"><EntryRow list item={item} active={isWide && panelItem?.id === item.id} onOpen={() => openDetail(item)} onDelete={onDelete && (() => onDelete(item))} /></div>)}
    </div>
  );

  // Only what is on the list counts, so a search never hides something about to be deleted.
  const selectedItems = selectedIds ? shown.filter((item) => selectedIds.has(item.id)) : [];
  const allSelected = shown.length > 0 && selectedItems.length === shown.length;
  const toggleSelected = (id) => setSelectedIds((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const renderSelectableRows = (items) => (
    <div className="divide-y divide-[color-mix(in_srgb,var(--text)_9%,transparent)]">
      {items.map((item) => {
        const checked = selectedIds.has(item.id);
        return (
          <div key={item.id} className="py-0.5">
            <button type="button" role="checkbox" aria-checked={checked} aria-label={[item.title, item.username].filter(Boolean).join(', ')} onClick={() => toggleSelected(item.id)} className={`flex w-full items-center gap-3.5 rounded-[18px] px-2 py-3 text-left transition-colors sm:px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)] ${checked ? 'bg-[color-mix(in_srgb,var(--primary)_14%,transparent)]' : ''}`}>
              <EntryIcon url={item.url} icon={item.icon} title={item.title} tone={getCategoryTone(categories, item.category)} className="h-12 w-12 rounded-[13px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[17px] font-semibold leading-snug text-[var(--text)]">{item.title}</span>
                <span className="block truncate text-sm text-[var(--text-muted)]">{item.username || '—'}</span>
              </span>
              <span aria-hidden="true" className={`mr-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${checked ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'ring-2 ring-inset ring-[color-mix(in_srgb,var(--text)_35%,transparent)]'}`}>{checked && <Check size={17} strokeWidth={3} />}</span>
            </button>
          </div>
        );
      })}
    </div>
  );

  const renderCategory = ({ cat, items }) => {
    const tone = getCategoryTone(categories, cat.name);
    const menuOpen = folderMenu === cat.name;
    const expanded = globalTerms.length > 0 || openCategory === cat.name;
    const menuItem = 'flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium hover:bg-[var(--surface-hover)]';
    const run = (action) => () => { setFolderMenu(null); action(); };
    return (
      <section key={cat.name} id={`category-${cat.name}`} aria-label={cat.name} className={`pv-cat relative rounded-[18px] md:rounded-[24px] ${expanded ? 'is-open' : ''} ${menuOpen ? 'z-[5]' : ''}`} style={{ '--tone': tone.base, '--tone-fill': tone.fill }}>
        <div className="flex items-center">
          <h2 className="pv-on-tone min-w-0 flex-1">
            <button type="button" onClick={() => toggleCategory(cat.name)} aria-expanded={expanded} aria-label={`${cat.name}, ${items.length ? `${items.length} ${items.length === 1 ? t('setOnePassword') : t('passwords').toLowerCase()}` : t('listCategoryEmpty')}`} className="pv-cat-head flex h-[var(--pv-cat-h)] w-full min-w-0 items-center gap-3 rounded-[18px] md:rounded-[24px] pl-3 pr-3 text-left md:gap-3.5 md:pl-4 md:pr-3.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]">
              <span className="flex w-8 shrink-0 justify-center md:w-[46px]"><CategoryPicture name={cat.name} icon={cat.icon} className="h-9 w-9 md:h-[54px] md:w-[54px]" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-[17px] font-bold md:text-[19px] leading-tight tracking-tight text-[var(--text)]">{cat.name}</span>
                <span className="mt-0.5 hidden truncate md:block text-[15px] text-[color-mix(in_srgb,var(--text)_90%,transparent)]">{items.length ? `${items.length} ${items.length === 1 ? t('setOnePassword') : t('passwords').toLowerCase()}` : t('listCategoryEmpty')}</span>
              </span>
              <span aria-hidden="true" className="min-w-[1.25rem] shrink-0 text-right text-[15px] font-semibold tabular-nums text-[var(--text-muted)] md:hidden">{items.length}</span>
              {!expanded && <ChevronRight size={19} aria-hidden="true" className="shrink-0 text-[color-mix(in_srgb,var(--text)_80%,transparent)]" />}
            </button>
          </h2>
          {expanded && (
            <div className="relative flex shrink-0 pr-2" data-folder-actions="true">
              <button type="button" onClick={() => setFolderMenu((current) => (current === cat.name ? null : cat.name))} className={`pv-on-tone ${ICON_BUTTON}`} aria-label={`${t('listOptionsFor')} ${cat.name}`} aria-expanded={menuOpen}><Ellipsis size={21} /></button>
              {!globalTerms.length && <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => toggleCategory(cat.name)} className={`pv-on-tone ${ICON_BUTTON}`}><ChevronRight size={20} className="-rotate-90" /></button>}
              {menuOpen && (
                <div className="absolute right-2 top-full z-40 w-60 overflow-hidden rounded-[18px] bg-[var(--surface)] py-1.5 text-[var(--text)] shadow-2xl shadow-black/50 ring-1 ring-[var(--border)]">
                  {isSystemCategory(cat.name) ? (
                    <button type="button" onClick={run(handleRemoveOtherDuplicates)} className={menuItem}><Copy size={18} /> {t('listDedupe')}</button>
                  ) : (
                    <>
                      <button type="button" onClick={run(() => openEditCategory(cat))} className={menuItem}><Edit size={18} /> {t('editCategory')}</button>
                      <button type="button" onClick={run(() => handleDeleteCategory(cat.name))} className={`${menuItem} text-[var(--danger)]`}><Trash size={18} /> {t('delete')}</button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="pv-cat-body" inert={!expanded}>
          <div className="min-h-0 overflow-hidden">
            <div className="px-2 pb-2.5">
              {renderRows(items)}
              <button type="button" onClick={() => handleOpenModal(null, cat.name)} className="pv-key mt-1.5 flex h-12 w-full items-center justify-center gap-2 rounded-[16px] text-[15px] font-semibold text-[var(--text)]"><Plus size={18} /> {t('addPassword')}</button>
            </div>
          </div>
        </div>
      </section>
    );
  };

  const emptyList = () => {
    if (view === 'favorites' && globalTerms.length && matches.length) {
      return { text: t('noData'), action: <Button variant="secondary" onClick={() => setView('all')} className="h-12">{t('listSearchAll')}</Button> };
    }
    if (globalTerms.length) return { text: t('noData') };
    if (view === 'favorites') return { text: t('listNoFavorites') };
    return { text: t('listEmpty'), action: <Button icon={Plus} onClick={() => handleOpenModal()} className="h-12">{t('addPassword')}</Button> };
  };
  const empty = (view === 'categories' ? groups : shown).length === 0 ? emptyList() : null;

  return (
    <div className="relative mx-auto h-full min-h-0 max-w-6xl">
      <div ref={scrollerRef} className="-mx-4 h-full overflow-y-auto overscroll-contain px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-10">
        <div className={isWide && !empty ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-start gap-10' : 'mx-auto max-w-3xl'}>
          <div className="min-w-0">
            <div className="hidden min-h-[44px] items-center justify-between gap-3 md:flex">
              <h1 className="truncate font-display text-[28px] font-extrabold leading-tight tracking-tight text-[var(--text)] sm:text-3xl">{t('passwords')}</h1>
              <div className="flex shrink-0 items-center gap-4">
                <p aria-live="polite" className="text-[15px] tabular-nums text-[var(--text-muted)]">{shown.length} {shown.length === 1 ? t('setOnePassword') : t('passwords').toLowerCase()}</p>
                <Button onClick={() => handleOpenModal()} icon={Plus} className="hidden h-12 !rounded-[17px] md:flex">{t('addPassword')}</Button>
              </div>
            </div>

            <div className="sticky -top-0.5 z-10 -mx-2 bg-[var(--bg)] px-2 pb-4 pt-0.5 sm:-mx-3 sm:px-3 md:pb-5 md:pt-3.5">
              <SegmentedChoice tones={VIEW_TONES} name="passwords-view" label={t('listView')} options={[['categories', t('categoriesLabel')], ['all', t('listAll')], ['favorites', t('listFavorites')]]} value={view} onChange={(next) => { setFolderMenu(null); setSelectedIds(null); setView(next); scrollerRef.current?.scrollTo(0, 0); }} />
              {view === 'all' && !empty && (selectedIds ? (
                <div className="mt-2">
                  <div className="flex min-h-[44px] items-center justify-between gap-2">
                    <p aria-live="polite" className="min-w-0 truncate pl-1 text-[15px] font-semibold tabular-nums text-[var(--text)]">{selectedItems.length === 1 ? t('listSelectedOne') : t('listSelectedMany').replace('{n}', selectedItems.length)}</p>
                    <button type="button" onClick={() => setSelectedIds(new Set(allSelected ? [] : shown.map((item) => item.id)))} className="h-11 shrink-0 rounded-xl px-2 text-[15px] font-semibold text-[var(--primary)]">{t(allSelected ? 'listSelectNone' : 'listSelectAll')}</button>
                  </div>
                  <div className="mt-1 flex gap-2.5">
                    <button type="button" onClick={() => setSelectedIds(null)} className="pv-key h-12 flex-1 rounded-2xl font-semibold text-[var(--text)]">{t('cancel')}</button>
                    <button type="button" disabled={!selectedItems.length} onClick={() => setPendingDelete(selectedItems)} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[#c62f3b] font-semibold text-white transition-colors hover:bg-[#ad2530] disabled:opacity-45"><Trash size={18} /> {t('delete')}</button>
                  </div>
                </div>
              ) : (
                <div className="mt-1 flex justify-end">
                  <button type="button" onClick={() => setSelectedIds(new Set())} className="flex h-11 items-center gap-2 rounded-xl px-2 text-[15px] font-semibold text-[var(--primary)]"><Check size={18} /> {t('listSelect')}</button>
                </div>
              ))}
            </div>

            {empty ? (
              <div className="flex min-h-[240px] flex-col items-center justify-center gap-4 px-6 text-center text-[var(--text-muted)]"><p>{empty.text}</p>{empty.action}</div>
            ) : view === 'categories' ? <div className="space-y-2.5 md:space-y-3.5">{groups.map(renderCategory)}</div> : <div className="-mx-2 sm:-mx-3">{view === 'all' && selectedIds ? renderSelectableRows(shown) : renderRows(shown, view === 'all' ? (item) => setPendingDelete([item]) : undefined)}</div>}

            {view === 'categories' && !globalTerms.length && (
              <button type="button" onClick={openNewCategory} className="pv-press mt-1.5 flex h-[52px] w-full items-center gap-3 rounded-[18px] px-3 text-left md:mt-2.5 md:h-[68px] md:gap-3.5 md:rounded-[24px] md:px-4 font-semibold text-[var(--text)] outline-dashed outline-[1.5px] -outline-offset-2 outline-[color-mix(in_srgb,var(--text)_22%,transparent)]">
                <span className="flex h-11 w-8 items-center md:w-[50px] justify-center text-[var(--primary)]"><FolderPlus size={24} fill="currentColor" fillOpacity={0.18} /></span> {t('newCategory')}
              </button>
            )}
          </div>

          {isWide && !empty && !panelItem && (
            <p className="sticky top-0 flex min-h-[320px] items-center justify-center rounded-[28px] px-10 text-center text-[var(--text-muted)] outline-dashed outline-[1.5px] -outline-offset-2 outline-[color-mix(in_srgb,var(--text)_16%,transparent)]">{t('listPick')}</p>
          )}
          {isWide && panelItem && (
            <section aria-label={panelItem.title} className="pv-panel sticky top-0 rounded-[28px] p-6">
              <PasswordDetail key={panelItem.id} item={panelItem} onEdit={() => editFromDetail(panelItem)} onDelete={() => deleteFromDetail(panelItem)} />
            </section>
          )}
        </div>
      </div>

      <div>
        <Modal hero isOpen={!isWide && !!openItem} onClose={() => setDetailItem(null)} title={openItem?.title || t('passwords')}>
          {openItem && (
            <PasswordDetail key={openItem.id} item={openItem} closeSpace onEdit={() => editFromDetail(openItem)} onDelete={() => deleteFromDetail(openItem)} />
          )}
        </Modal>

        <Modal hero="form" isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingItem ? t('edit') : t('addPassword')}>
          <PasswordForm form={form} setForm={setForm} onSubmit={handleSave} onCancel={() => setIsModalOpen(false)} onDelete={editingItem ? () => handleDelete(editingItem.id) : undefined} />
        </Modal>

        <Modal isOpen={!!pendingDelete} onClose={() => setPendingDelete(null)} title={pendingDelete?.length > 1 ? t('deletePasswordsTitle').replace('{n}', pendingDelete.length) : t('deletePasswordTitle')}>
          {pendingDelete && (
            <div className="space-y-5">
              <div className="space-y-3">
                {pendingDelete.slice(0, 4).map((item) => (
                  <div key={item.id} className="flex items-center gap-3.5">
                    <EntryIcon url={item.url} icon={item.icon} title={item.title} tone={getCategoryTone(categories, item.category)} className="h-12 w-12 rounded-[13px]" />
                    <div className="min-w-0">
                      <p className="truncate text-[17px] font-semibold text-[var(--text)]">{item.title}</p>
                      <p className="truncate text-sm text-[var(--text-muted)]">{item.username || '—'}</p>
                    </div>
                  </div>
                ))}
                {pendingDelete.length > 4 && <p className="text-[15px] font-semibold text-[var(--text)]">{t('deleteMore').replace('{n}', pendingDelete.length - 4)}</p>}
              </div>
              <p className="text-[15px] text-[var(--text-muted)]">{t(pendingDelete.length > 1 ? 'deletePasswordsHint' : 'deletePasswordHint')}</p>
              <div className="flex gap-3">
                <button type="button" autoFocus onClick={() => setPendingDelete(null)} className="pv-key h-12 flex-1 rounded-2xl font-semibold text-[var(--text)]">{t('cancel')}</button>
                <button type="button" onClick={confirmPendingDelete} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[#c62f3b] font-semibold text-white transition-colors hover:bg-[#ad2530]"><Trash size={18} /> {t('delete')}</button>
              </div>
            </div>
          )}
        </Modal>

        <Modal isOpen={isCatModalOpen} onClose={() => setIsCatModalOpen(false)} title={editingCategory ? t('editCategory') : t('newCategory')}>
          <form onSubmit={handleAddCategory} className="space-y-4">
            <Input label={t('categoryName')} value={newCatName} onChange={e => setNewCatName(e.target.value)} required autoFocus={!editingCategory} />
            <CategoryIconPicker name={newCatName} value={newCatIcon} onChange={setNewCatIcon} />
            <p className="text-xs text-[var(--text-muted)]">
              A cor desta pasta é atribuída automaticamente e não se repete.
            </p>
            <div className="sticky bottom-0 z-10 -mx-5 flex space-x-3 bg-[var(--surface)] px-5 py-3">
              <Button type="button" variant="secondary" onClick={() => setIsCatModalOpen(false)} className="flex-1">{t('cancel')}</Button>
              <Button type="submit" className="flex-1">{t('save')}</Button>
            </div>
          </form>
        </Modal>
      </div>
    </div>
  );
};

const EMPTY_CARD = { name: '', number: '', holder: '', expiry: '', cvv: '', pin: '', color: CARD_FINISHES[0].id };

const formatExpiry = (value) => {
  const digits = value.replace(/\D/g, '').replace(/^(\d{2})20(\d{2})$/, '$1$2').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
};

// One form for creating and editing a card, wherever it is opened from.
const CardForm = ({ form, setForm, onSubmit, onCancel, onDelete }) => {
  const { t } = useContext(AppContext);
  const [revealed, setRevealed] = useState(false);
  const [cvvFocused, setCvvFocused] = useState(false);
  const finishChosen = useRef(!!form.id);
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  const setName = (name) => {
    const suggestion = finishChosen.current ? null : BANK_FINISHES.find(([pattern]) => pattern.test(name));
    set(suggestion ? { name, color: suggestion[1] } : { name });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <VisualCard card={revealed ? form : { ...form, cvv: '•'.repeat((form.cvv || '').length) }} flipped={cvvFocused} plain />

      <div className={FORM_GROUP}>
        <FormField label={t('cardLabel')}>
          <input className={FORM_INPUT} value={form.name || ''} onChange={(e) => setName(e.target.value)} placeholder="ex.: Millennium débito" autoComplete="off" required />
        </FormField>
        <FormField label={t('cardNumber')}>
          <input className={`${FORM_INPUT} font-mono`} value={formatCardNumber(form.number || '')} onChange={(e) => set({ number: e.target.value.replace(/\D/g, '') })} placeholder="0000 0000 0000 0000" inputMode="numeric" autoComplete="off" maxLength={19} required />
        </FormField>
        <FormField label={t('cardHolder')}>
          <input className={FORM_INPUT} value={form.holder || ''} onChange={(e) => set({ holder: e.target.value.toUpperCase() })} autoCapitalize="characters" autoComplete="off" />
        </FormField>
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between gap-3 pl-1">
          <h3 className="text-[15px] font-semibold text-[var(--text)]">{t('cardSecurity')}</h3>
          <button type="button" onClick={() => setRevealed((value) => !value)} aria-pressed={revealed} className="pv-key flex h-11 items-center gap-1.5 rounded-[14px] px-3.5 text-sm font-semibold text-[var(--text)]">
            {revealed ? <EyeOff size={17} /> : <Eye size={17} />} {revealed ? t('hide') : t('show')}
          </button>
        </div>
        <div className="pv-well grid grid-cols-3 divide-x divide-[color-mix(in_srgb,var(--text)_9%,transparent)] overflow-hidden rounded-[22px]">
          <FormField label={t('expiryShort')}>
            <input className={`${FORM_INPUT} font-mono`} value={form.expiry || ''} onChange={(e) => set({ expiry: formatExpiry(e.target.value) })} placeholder="MM/AA" inputMode="numeric" autoComplete="off" />
          </FormField>
          <FormField label="CVV">
            <input className={`${FORM_INPUT} font-mono`} type={revealed ? 'text' : 'password'} value={form.cvv || ''} onFocus={() => setCvvFocused(true)} onBlur={() => setCvvFocused(false)} onChange={(e) => set({ cvv: e.target.value.replace(/\D/g, '') })} inputMode="numeric" autoComplete="off" maxLength={4} />
          </FormField>
          <FormField label="PIN">
            <input className={`${FORM_INPUT} font-mono`} type={revealed ? 'text' : 'password'} value={form.pin || ''} onChange={(e) => set({ pin: e.target.value.replace(/\D/g, '') })} inputMode="numeric" autoComplete="off" maxLength={6} />
          </FormField>
        </div>
      </section>

      <fieldset>
        <legend className="mb-2.5 pl-1 text-[15px] font-semibold text-[var(--text)]">{t('cardColor')}</legend>
        <div className="grid grid-cols-5 gap-2.5">
          {CARD_FINISHES.map((finish) => {
            const selected = getCardFinish(form.color).id === finish.id;
            return (
              <label key={finish.id} className="relative cursor-pointer" title={finish.name}>
                <input type="radio" name="card-finish" checked={selected} onChange={() => { finishChosen.current = true; set({ color: finish.id }); }} className="peer sr-only" aria-label={finish.name} />
                <span className={`flex aspect-[1.5] items-center justify-center rounded-[13px] text-white peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--primary)] ${selected ? 'outline outline-2 outline-offset-2 outline-[var(--text)]' : ''}`} style={cardFinishStyle(finish)}>
                  {selected && <Check size={20} strokeWidth={3} />}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <FormFooter onCancel={onCancel} onDelete={onDelete} />
    </form>
  );
};

const CardManager = () => {
  const { cards, setCards, t, globalSearch, registerScreenBackHandler } = useContext(AppContext);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [detailCard, setDetailCard] = useState(null);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    if (!flipped) return undefined;
    const timer = setTimeout(() => setFlipped(false), 8000);
    return () => clearTimeout(timer);
  }, [flipped]);

  const openDetail = (card) => { setFlipped(false); setDetailCard(card); };
  const globalTerms = useMemo(() => splitSearchTerms(globalSearch), [globalSearch]);

  const [form, setForm] = useState(EMPTY_CARD);

  const handleOpenModal = (item = null) => {
    if (item) { setEditingItem(item); setForm(item); }
    else { setEditingItem(null); setForm(EMPTY_CARD); }
    setIsModalOpen(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (editingItem) { setCards(prev => prev.map(c => c.id === editingItem.id ? { ...form, id: c.id, date: Date.now() } : c)); }
    else { setCards(prev => [{ ...form, id: Date.now().toString(), date: Date.now() }, ...prev]); }
    setIsModalOpen(false);
  };

  const handleDelete = (id) => {
    if (window.confirm(t('confirmDelete'))) { setCards(prev => prev.map(c => c.id === id ? { ...c, deletedAt: Date.now() } : c)); setIsModalOpen(false); }
  };

  const activeCards = useMemo(() => cards.filter((item) => !isTrashedVaultEntry(item)), [cards]);

  const filteredCards = useMemo(() => (
    activeCards.filter((card) => matchesSearchTerms(cardSearchFields(card), globalTerms))
  ), [activeCards, globalTerms]);

  useEffect(() => registerScreenBackHandler(() => {
    if (isModalOpen) {
      setIsModalOpen(false);
      return true;
    }
    if (detailCard) {
      setDetailCard(null);
      return true;
    }
    return false;
  }), [registerScreenBackHandler, isModalOpen, detailCard]);

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col animate-in fade-in">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-[28px] font-extrabold leading-tight tracking-tight text-[var(--text)] sm:text-3xl">{t('cards')}</h1>
          <p className="text-sm text-[var(--text-muted)]">{activeCards.length} {activeCards.length === 1 ? t('addCard').split(' ')[1].toLowerCase() : t('cards').toLowerCase()}</p>
        </div>
        <Button onClick={() => handleOpenModal()} icon={Plus} className="h-12 shrink-0 !rounded-[17px]">{t('addCard')}</Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] md:pb-20">
        {filteredCards.length === 0 ? (
          activeCards.length > 0 ? (
            <p className="py-10 text-center text-[var(--text-muted)]">{t('noData')}</p>
          ) : (
            <button type="button" onClick={() => handleOpenModal()} className="flex aspect-[1.586] w-full max-w-md flex-col items-center justify-center gap-3 rounded-[22px] border-2 border-dashed border-[color-mix(in_srgb,var(--text)_22%,transparent)] px-6 text-center transition-colors hover:border-[var(--primary)]">
              <BarIcon name="cards" size={52} />
              <span className="text-[var(--text-muted)]">{t('cardsEmpty')}</span>
              <span className="font-bold text-[var(--text)]">{t('addCard')}</span>
            </button>
          )
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-3">
            {filteredCards.map((card) => <VisualCard key={card.id} card={card} onClick={() => openDetail(card)} />)}
          </div>
        )}
      </div>

      <Modal hero isOpen={!!detailCard} onClose={() => setDetailCard(null)} title={detailCard?.name || t('cards')}>
        {detailCard && (
          <div className="space-y-4">
            <div>
              <VisualCard card={detailCard} plain flipped={flipped} onClick={() => setFlipped((value) => !value)} label={`${detailCard.name}. ${t('cardFlipHint')}`} />
              <p className="mt-3 flex items-center justify-center gap-1.5 text-sm text-[var(--text-muted)]"><RefreshCw size={14} /> {t('cardFlipHint')}</p>
            </div>

            <div className="pv-well divide-y divide-[color-mix(in_srgb,var(--text)_9%,transparent)] rounded-[22px] px-4 [&>*]:border-b-0">
              {[
                { label: t('cardNumber'), value: detailCard.number ? formatCardNumber(detailCard.number) : '', mask: maskedCardNumber(detailCard.number) },
                { label: t('cvv'), value: detailCard.cvv, mask: '•••' },
                { label: t('pin'), value: detailCard.pin, mask: '••••' },
              ].map((field) => (
                <DetailField key={field.label} label={field.label}>
                  {field.value
                    ? <SecretText text={field.value} mask={field.mask} containerClassName="-my-1" textClassName="min-w-0 flex-1 !tracking-normal text-[17px] font-semibold" toggleClassName="flex h-11 w-10 items-center justify-center" copyClassName="-mr-2.5 flex h-11 w-11 items-center justify-center" />
                    : '—'}
                </DetailField>
              ))}
              <div className="grid grid-cols-[1.7fr_1fr] gap-3 [&>*]:border-b-0">
                <DetailField label={t('cardHolder')}>{detailCard.holder || '—'}</DetailField>
                <DetailField label={t('expiryShort')}>{detailCard.expiry || '—'}</DetailField>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button type="button" onClick={() => { const card = detailCard; setDetailCard(null); handleOpenModal(card); }} className="pv-key flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-semibold text-[var(--text)]"><Edit size={18} /> {t('edit')}</button>
              <button type="button" onClick={() => { const { id } = detailCard; setDetailCard(null); handleDelete(id); }} className="pv-key flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-semibold text-[var(--danger)]"><Trash size={18} /> {t('delete')}</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal hero="form" isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingItem ? t('edit') : t('addCard')}>
        <CardForm form={form} setForm={setForm} onSubmit={handleSave} onCancel={() => setIsModalOpen(false)} onDelete={editingItem ? () => handleDelete(editingItem.id) : undefined} />
      </Modal>
    </div>
  );
};

const GlobalQuickCreateModals = () => {
  const { quickCreate, setQuickCreate, draftPassword, setDraftPassword, setPasswords, setCards, t } = useContext(AppContext);
  const [passwordForm, setPasswordForm] = useState({ title: '', url: '', username: '', password: '', notes: '', category: 'Other', favorite: false });
  const [cardForm, setCardForm] = useState(EMPTY_CARD);

  useEffect(() => {
    if (quickCreate === 'password') {
      setPasswordForm({ title: '', url: '', username: '', password: draftPassword, notes: '', category: 'Other', favorite: false });
      setDraftPassword('');
    }
    if (quickCreate === 'card') {
      setCardForm(EMPTY_CARD);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the draft is only read when the form opens
  }, [quickCreate]);

  if (!quickCreate) return null;

  const handleSavePassword = (e) => {
    e.preventDefault();
    setPasswords(prev => [{ ...passwordForm, customFields: cleanCustomFields(passwordForm.customFields), id: Date.now().toString(), date: Date.now() }, ...prev]);
    setQuickCreate(null);
  };

  const handleSaveCard = (e) => {
    e.preventDefault();
    setCards(prev => [{ ...cardForm, id: Date.now().toString(), date: Date.now() }, ...prev]);
    setQuickCreate(null);
  };

  return (
    <>
      <Modal hero="form" isOpen={quickCreate === 'password'} onClose={() => setQuickCreate(null)} title={t('addPassword')}>
        <PasswordForm form={passwordForm} setForm={setPasswordForm} onSubmit={handleSavePassword} onCancel={() => setQuickCreate(null)} />
      </Modal>

      <Modal hero="form" isOpen={quickCreate === 'card'} onClose={() => setQuickCreate(null)} title={t('addCard')}>
        <CardForm form={cardForm} setForm={setCardForm} onSubmit={handleSaveCard} onCancel={() => setQuickCreate(null)} />
      </Modal>
    </>
  );
};

const GlobalQuickEditModals = () => {
  const { quickEdit, setQuickEdit, setPasswords, setCards, t } = useContext(AppContext);
  const [passwordForm, setPasswordForm] = useState(null);
  const [cardForm, setCardForm] = useState(null);

  useEffect(() => {
    if (!quickEdit) {
      setPasswordForm(null);
      setCardForm(null);
      return;
    }

    if (quickEdit.type === 'password') {
      setPasswordForm({ ...quickEdit.item });
      setCardForm(null);
    }

    if (quickEdit.type === 'card') {
      setCardForm({ ...quickEdit.item });
      setPasswordForm(null);
    }
  }, [quickEdit]);

  if (!quickEdit) return null;

  const handleSavePassword = (e) => {
    e.preventDefault();
    setPasswords(prev => prev.map(p => p.id === passwordForm.id ? { ...passwordForm, customFields: cleanCustomFields(passwordForm.customFields), date: Date.now() } : p));
    setQuickEdit(null);
  };

  const handleSaveCard = (e) => {
    e.preventDefault();
    setCards(prev => prev.map(c => c.id === cardForm.id ? { ...cardForm, date: Date.now() } : c));
    setQuickEdit(null);
  };

  return (
    <>
      <Modal hero="form" isOpen={quickEdit?.type === 'password'} onClose={() => setQuickEdit(null)} title={t('edit')}>
        {passwordForm && <PasswordForm form={passwordForm} setForm={setPasswordForm} onSubmit={handleSavePassword} onCancel={() => setQuickEdit(null)} />}
      </Modal>

      <Modal hero="form" isOpen={quickEdit?.type === 'card'} onClose={() => setQuickEdit(null)} title={t('edit')}>
        {cardForm && <CardForm form={cardForm} setForm={setCardForm} onSubmit={handleSaveCard} onCancel={() => setQuickEdit(null)} />}
      </Modal>
    </>
  );
};

// Unbiased random index from the browser's cryptographic generator.
const randomIndex = (size) => {
  const limit = Math.floor(0x100000000 / size) * size;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer); while (buffer[0] >= limit);
  return buffer[0] % size;
};

const GENERATOR_MIN = 8;
const GENERATOR_MAX = 64;
const GENERATOR_TYPES = [
  { id: 'upper', label: 'genUpper', sample: 'ABC', color: 'var(--text)', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { id: 'lower', label: 'genLower', sample: 'abc', color: 'var(--text)', chars: 'abcdefghijklmnopqrstuvwxyz' },
  { id: 'numbers', label: 'genNumbers', sample: '123', color: 'var(--pv-digit)', chars: '0123456789' },
  { id: 'symbols', label: 'genSymbols', sample: '#$&', color: 'var(--pv-symbol)', chars: '!@#$%^&*()_+~`|}{[]:;?><,./-=' },
];

const PasswordGenerator = () => {
  const { t, copyToClipboard, showToast, setDraftPassword, setQuickCreate } = useContext(AppContext);
  const [length, setLength] = useState(16);
  const [opts, setOpts] = useState({ upper: true, lower: true, numbers: true, symbols: true });
  const [generated, setGenerated] = useState('');
  const [rolls, setRolls] = useState(0);
  const panelRef = useRef(null);

  const [themePrompt, setThemePrompt] = useState('');
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiFallbackNotice, setAiFallbackNotice] = useState('');

  const generate = useCallback(() => {
    const sets = GENERATOR_TYPES.filter(({ id }) => opts[id]).map(({ chars }) => chars);
    const chars = sets.join('');
    // Draw again until every chosen type is in, so the options always match the result.
    let pwd = '';
    do {
      pwd = Array.from({ length }, () => chars.charAt(randomIndex(chars.length))).join('');
    } while (!sets.every((set) => [...pwd].some((ch) => set.includes(ch))));
    setGenerated(pwd);
  }, [length, opts]);

  useEffect(() => { generate(); }, [generate]);

  const handleSmartPassphrase = async (event) => {
    event.preventDefault();
    if (!themePrompt.trim()) return;
    setIsGeneratingAI(true);
    try {
      const prompt = `Gere uma passphrase altamente segura mas fácil de memorizar baseada exclusivamente no tema: "${themePrompt}". A passphrase deve consistir em 3 a 4 palavras (separadas por hífen). DEVE conter pelo menos uma letra maiúscula, um número e um símbolo especial (ex: !@#$%). A língua deve ser adequada ao tema sugerido. Exemplo de formato: Foguete-Espacial-99!.`;
      const schema = {
        type: "OBJECT",
        properties: {
          passphrase: { type: "STRING" }
        }
      };
      const result = await callGemini(prompt, schema);
      if (result && result.passphrase) {
        setGenerated(result.passphrase);
        setAiFallbackNotice('');
      } else {
        setGenerated(buildFallbackPassphrase(themePrompt));
        setAiFallbackNotice(t('genPhraseLocal'));
      }
    } catch {
      setGenerated(buildFallbackPassphrase(themePrompt));
      setAiFallbackNotice(t('genPhraseLocal'));
    } finally {
      setRolls((value) => value + 1);
      setIsGeneratingAI(false);
      // The form sits below the display, which may be out of view on a phone.
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const roll = () => { generate(); setAiFallbackNotice(''); setRolls((value) => value + 1); };

  const toggleType = (id) => {
    const next = { ...opts, [id]: !opts[id] };
    if (!Object.values(next).some(Boolean)) { showToast(t('genKeepOne')); return; }
    setOpts(next);
  };

  const changeLength = (value) => setLength(Math.min(GENERATOR_MAX, Math.max(GENERATOR_MIN, value)));
  const characters = [...generated];
  const textSize = characters.length <= 16 ? 'text-[26px] min-[380px]:text-[29px]' : characters.length <= 32 ? 'text-[23px]' : 'text-[18px]';

  return (
    <div className="mx-auto max-w-5xl pb-6 animate-in fade-in">
      <h1 className="mb-4 font-display text-[28px] font-extrabold leading-tight tracking-tight text-[var(--text)] sm:text-3xl">{t('generator')}</h1>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start lg:gap-6">
        <section ref={panelRef} className="pv-gen-panel rounded-[28px] p-3">
          <div className="pv-gen-display rounded-[20px] px-4 pb-4 pt-3">
            <p className={`flex min-h-[112px] items-center font-mono font-semibold leading-[1.3] text-[var(--text)] ${textSize}`}>
              <span className="sr-only">{generated}</span>
              <span aria-hidden="true" className="w-full break-all text-center [text-wrap:balance]">
                {characters.map((ch, index) => (
                  <span key={`${rolls}-${index}`} className={rolls ? 'pv-gen-char' : undefined} style={{ animationDelay: `${Math.min(index * 14, 320)}ms`, color: /\p{L}|\s/u.test(ch) ? undefined : /\d/.test(ch) ? 'var(--pv-digit)' : 'var(--pv-symbol)' }}>{ch}</span>
                ))}
              </span>
            </p>
            <div className="mt-2 flex items-center justify-between gap-3">
              <StrengthMeter password={generated} />
              <span className="shrink-0 text-sm text-[var(--text-muted)]">{characters.length} {t('genCharacters')}</span>
            </div>
          </div>

          <div className="mt-3 flex gap-2.5">
            <button type="button" onClick={() => copyToClipboard(generated)} className="pv-press flex h-14 flex-1 items-center justify-center gap-2.5 rounded-[18px] bg-white text-[17px] font-bold text-[#1a2328]"><Copy size={20} /> {t('copy')}</button>
            <button type="button" onClick={roll} className="pv-press flex h-14 flex-1 items-center justify-center gap-2.5 rounded-[18px] bg-black/[0.18] text-[17px] font-bold text-[var(--on-primary)] shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.28)]">
              <RefreshCw size={20} className="transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `rotate(${rolls * 180}deg)` }} /> {t('generate')}
            </button>
          </div>
          <button type="button" onClick={() => { setDraftPassword(generated); setQuickCreate('password'); }} className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-[16px] text-[15px] font-semibold text-[var(--on-primary)] hover:bg-black/[0.08]"><Plus size={18} /> {t('genSave')}</button>
        </section>

        <div className="space-y-5">
          <section className="pv-well rounded-[24px] px-4 pb-3 pt-4">
            <div className="flex items-baseline justify-between">
              <label htmlFor="generator-length" className="text-[15px] font-semibold text-[var(--text)]">{t('genLength')}</label>
              <output htmlFor="generator-length" className="font-display text-[28px] font-extrabold leading-none tabular-nums text-[var(--text)]">{length}</output>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button type="button" onClick={() => changeLength(length - 1)} disabled={length <= GENERATOR_MIN} aria-label={t('genLess')} className="pv-key flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-2xl font-semibold leading-none text-[var(--text)] disabled:opacity-40">−</button>
              <input id="generator-length" type="range" min={GENERATOR_MIN} max={GENERATOR_MAX} value={length} onChange={(e) => changeLength(Number(e.target.value))} className="pv-range min-w-0 flex-1" style={{ '--fill': `${((length - GENERATOR_MIN) / (GENERATOR_MAX - GENERATOR_MIN)) * 100}%` }} />
              <button type="button" onClick={() => changeLength(length + 1)} disabled={length >= GENERATOR_MAX} aria-label={t('genMore')} className="pv-key flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-2xl font-semibold leading-none text-[var(--text)] disabled:opacity-40">+</button>
            </div>
          </section>

          <fieldset>
            <legend className="mb-2.5 pl-1 text-[15px] font-semibold text-[var(--text)]">{t('genTypes')}</legend>
            <div className="grid grid-cols-2 gap-2.5">
              {GENERATOR_TYPES.map(({ id, label, sample, color }) => (
                <label key={id} className={`pv-gen-type relative flex min-h-[76px] cursor-pointer items-center justify-between gap-2 rounded-[20px] px-4 py-3 ${opts[id] ? 'is-on' : ''}`}>
                  <input type="checkbox" className="sr-only" checked={opts[id]} onChange={() => toggleType(id)} />
                  <span className="min-w-0">
                    <span aria-hidden="true" className="block font-mono text-[21px] font-bold leading-tight" style={{ color: opts[id] ? color : 'var(--text-muted)' }}>{sample}</span>
                    <span className={`block text-[15px] font-medium ${opts[id] ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{t(label)}</span>
                  </span>
                  <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${opts[id] ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--text)_28%,transparent)]'}`}>
                    {opts[id] && <Check size={15} strokeWidth={3} />}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <form onSubmit={handleSmartPassphrase}>
            <h2 className="mb-2.5 pl-1 text-[15px] font-semibold text-[var(--text)]">{t('genPhrase')}</h2>
            <div className="pv-field flex h-[58px] items-center gap-2 rounded-[20px] pl-4 pr-1.5">
              <input type="text" value={themePrompt} onChange={(e) => setThemePrompt(e.target.value)} placeholder={t('genPhraseTheme')} aria-label={t('genPhraseTheme')} className="h-full min-w-0 flex-1 bg-transparent text-base font-medium text-[var(--text)] outline-none placeholder:font-normal placeholder:text-[var(--text-muted)]" />
              <button type="submit" disabled={isGeneratingAI || !themePrompt.trim()} className="pv-key flex h-[46px] shrink-0 items-center gap-2 rounded-[15px] px-4 text-[15px] font-semibold text-[var(--text)] disabled:opacity-50">
                {isGeneratingAI ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} className="text-[var(--primary)]" />} {t('genPhraseCreate')}
              </button>
            </div>
            {aiFallbackNotice && <p role="status" className="mt-2.5 pl-1 text-sm text-[var(--text-muted)]">{aiFallbackNotice}</p>}
          </form>
        </div>
      </div>
    </div>
  );
};

// Trashed items are removed for good after 30 days.
const daysUntilPurge = (item) => Math.max(0, Math.ceil((TRASH_RETENTION_MS - (Date.now() - getDeletedAtValue(item))) / 86400000));

const SettingsGroup = ({ title, className = '', children }) => (
  <section className={className}>
    <h2 className="mb-2.5 pl-1 font-display text-lg font-bold text-[var(--text)]">{title}</h2>
    <div className="pv-well divide-y divide-[color-mix(in_srgb,var(--text)_9%,transparent)] overflow-hidden rounded-[24px]">{children}</div>
  </section>
);

const SettingsLabel = ({ icon, label, detail }) => (
  <>
    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[color-mix(in_srgb,var(--primary)_16%,transparent)] text-[var(--primary)]">{React.createElement(icon, { size: 21 })}</span>
    <span className="min-w-0 flex-1">
      <span className="block text-base font-semibold leading-snug text-[var(--text)]">{label}</span>
      {detail && <span className="block text-sm leading-snug text-[var(--text-muted)]">{detail}</span>}
    </span>
  </>
);

const SettingsRow = ({ icon, label, detail, onClick, children }) => (
  <button type="button" onClick={onClick} className="flex min-h-[72px] w-full items-center gap-3.5 py-3 pl-3.5 pr-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--text)_5%,transparent)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]">
    <SettingsLabel icon={icon} label={label} detail={detail} />
    {children}
    <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
  </button>
);

const SettingsBlock = ({ icon, label, detail, status, statusOn, children }) => (
  <div className="space-y-3 p-3.5">
    <div className="flex items-center gap-3.5">
      <SettingsLabel icon={icon} label={label} detail={detail} />
      {status && (
        <span className="flex shrink-0 items-center gap-1.5 self-start pt-0.5 text-sm font-semibold text-[var(--text)]">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: statusOn ? '#46b97a' : 'color-mix(in srgb, var(--text) 30%, transparent)' }} /> {status}
        </span>
      )}
    </div>
    {children}
  </div>
);

const SettingsError = ({ children }) => (
  <p role="alert" className="flex items-start gap-2.5 rounded-[16px] bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] px-4 py-3 text-[15px] font-medium text-[var(--text)]">
    <AlertTriangle size={19} className="mt-0.5 shrink-0 text-[var(--danger)]" /> {children}
  </p>
);

// Colours of the three views of the passwords page.
const VIEW_TONES = {
  categories: { fill: '#d32a3f', ink: '#ffffff', icon: LayoutGrid },
  all: { fill: '#1d63dc', ink: '#ffffff', icon: List },
  favorites: { fill: '#1a8446', ink: '#ffffff', icon: Star },
};

const SegmentedChoice = ({ name, label, options, value, onChange, tones }) => (
  <div role="radiogroup" aria-label={label} className={`flex ${tones ? 'gap-2' : 'gap-1 rounded-[16px] bg-[color-mix(in_srgb,var(--text)_6%,transparent)] p-1'}`}>
    {options.map(([id, text]) => (
      <label key={id} className={`min-w-0 cursor-pointer ${tones ? 'flex-auto' : 'flex-1'}`}>
        <input type="radio" name={name} checked={value === id} onChange={() => onChange(id)} className="peer sr-only" />
        <span
          style={tones && { '--tone-fill': tones[id].fill, '--tone-ink': tones[id].ink }}
          className={`flex items-center justify-center whitespace-nowrap text-[15px] tracking-tight transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--primary)] ${tones
            ? `pv-tab h-11 gap-1.5 rounded-full px-1.5 font-bold ${value === id ? 'is-on' : ''}`
            : `h-11 rounded-[13px] font-semibold ${value === id ? 'pv-primary text-[var(--on-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`}`}
        >{tones && createElement(tones[id].icon, { size: 16, strokeWidth: 2.6, 'aria-hidden': true, className: 'hidden shrink-0 min-[360px]:block' })}{text}</span>
      </label>
    ))}
  </div>
);

const EyeToggle = ({ shown, onToggle }) => {
  const { t } = useContext(AppContext);
  return (
    <button type="button" onClick={onToggle} aria-label={shown ? t('hide') : t('show')} aria-pressed={shown} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text)]">
      {shown ? <EyeOff size={20} /> : <Eye size={20} />}
    </button>
  );
};

const SettingsScreen = () => {
  const {
    theme, setTheme,
    lang, setLang,
    timeoutMinutes, setTimeoutMinutes,
    t, showToast,
    setIsLocked, setMasterHash, setVaultKey, setVaultKeyRaw, setVaultKeyWrapMaster, setVaultSalt, setVaultVersion, setActiveTab,
    userId, masterHash, vaultSalt, vaultVersion, vaultKey, vaultKeyRaw, vaultKeyWrapMaster, passwords, setPasswords, cards, setCards, categories, setCategories,
    passkeyCredentials, setPasskeyCredentials, hasPasskeys, setHasPasskeys, nativeBiometricsEnabled, setNativeBiometricsEnabled, syncVault, adoptSyncBase, getSyncBase, registerScreenBackHandler, nativeAutofill,
  } = useContext(AppContext);
  const [isMasterModalOpen, setIsMasterModalOpen] = useState(false);
  const [showMasterPwd, setShowMasterPwd] = useState(false);
  const [panel, setPanel] = useState(null); // 'theme' | 'backup' | 'trash' | 'import'
  const [showBackupPwd, setShowBackupPwd] = useState(false);
  const [currentMasterPwd, setCurrentMasterPwd] = useState('');
  const [newMasterPwd, setNewMasterPwd] = useState('');
  const [confirmNewMasterPwd, setConfirmNewMasterPwd] = useState('');
  const [isChangingMaster, setIsChangingMaster] = useState(false);
  const [masterChangeError, setMasterChangeError] = useState('');
  const [isBiometricBusy, setIsBiometricBusy] = useState(false);
  const [biometricError, setBiometricError] = useState('');
  const [isAutofillBusy, setIsAutofillBusy] = useState(false);
  const [autofillError, setAutofillError] = useState('');
  const [backupPassword, setBackupPassword] = useState('');
  const [isBackupBusy, setIsBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState('');
  const backupInputRef = useRef(null);
  const bitwardenInputRef = useRef(null);
  const [bitwardenImportRows, setBitwardenImportRows] = useState([]);
  const [bitwardenImportFileName, setBitwardenImportFileName] = useState('');
  const [bitwardenImportBusy, setBitwardenImportBusy] = useState(false);
  const [bitwardenImportError, setBitwardenImportError] = useState('');
  const [bitwardenDuplicateMode, setBitwardenDuplicateMode] = useState('ignore');
  const identifier = getPersistedAuthIdentifier() || '';
  const currentVaultKeyWrapMaster = vaultKeyWrapMaster || null;

  const activePasswords = useMemo(() => passwords.filter((item) => !isTrashedVaultEntry(item)), [passwords]);
  const trashedPasswords = useMemo(() => passwords.filter((item) => isTrashedVaultEntry(item)), [passwords]);
  const trashedCards = useMemo(() => cards.filter((item) => isTrashedVaultEntry(item)), [cards]);

  const handleRestoreTrashItem = async (item, kind) => {
    const nextItem = stripTrashMetadata(item);
    let nextP = passwords;
    let nextC = cards;
    if (kind === 'password') { nextP = passwords.map(p => p.id === item.id ? nextItem : p); setPasswords(nextP); }
    else { nextC = cards.map(c => c.id === item.id ? nextItem : c); setCards(nextC); }
    try {
      await syncVault({ nextPasswords: nextP, nextCards: nextC, nextCategories: categories });
      showToast(t('trashRestored'));
    } catch (err) {
      setPasswords(passwords);
      setCards(cards);
      showToast(t('trashRestoreFailed'));
    }
  };

  const handleDeleteForever = async (id, kind) => {
    if (!window.confirm(t('trashDeleteConfirm'))) return;
    let nextP = passwords;
    let nextC = cards;
    if (kind === 'password') { nextP = passwords.filter(p => p.id !== id); setPasswords(nextP); }
    else { nextC = cards.filter(c => c.id !== id); setCards(nextC); }
    try {
      await syncVault({ nextPasswords: nextP, nextCards: nextC, nextCategories: categories });
      showToast(t('trashDeletedForever'));
    } catch (err) {
      setPasswords(passwords);
      setCards(cards);
      showToast(t('trashDeleteFailed'));
    }
  };

  const handleEmptyTrash = async () => {
    if (!window.confirm(t('trashEmptyConfirm'))) return;
    const nextP = passwords.filter(p => !isTrashedVaultEntry(p));
    const nextC = cards.filter(c => !isTrashedVaultEntry(c));
    setPasswords(nextP);
    setCards(nextC);
    try {
      await syncVault({ nextPasswords: nextP, nextCards: nextC, nextCategories: categories });
      showToast(t('trashEmptied'));
    } catch (err) {
      setPasswords(passwords);
      setCards(cards);
      showToast(t('trashEmptyFailed'));
    }
  };

  const bitwardenImportSummary = useMemo(() => {
    const total = bitwardenImportRows.length;
    const duplicates = bitwardenImportRows.filter((row) => row.duplicateId).length;
    const newItems = bitwardenImportRows.filter((row) => !row.duplicateId).length;
    const ignored = bitwardenImportRows.filter((row) => row.duplicateId && row.action === 'ignore').length;
    const importable = bitwardenImportRows.filter((row) => !row.duplicateId || row.action === 'replace').length;
    return {
      total,
      duplicates,
      newItems,
      ignored,
      importable,
    };
  }, [bitwardenImportRows]);

  const resetBitwardenImport = () => {
    setBitwardenImportRows([]);
    setBitwardenImportFileName('');
    setBitwardenImportError('');
    setBitwardenDuplicateMode('ignore');
    if (bitwardenInputRef.current) {
      bitwardenInputRef.current.value = '';
    }
  };

  const handleBitwardenImportFile = async (file) => {
    if (!file) return;

    setBitwardenImportBusy(true);
    setBitwardenImportError('');

    try {
      const raw = await file.text();
      const records = parseBitwardenCsv(raw);
      if (!records.length) {
        throw new Error('O CSV não contém registos importáveis.');
      }

      const previewRows = [];
      records.forEach((record, index) => {
        const mapped = mapBitwardenRecordToPassword(record);
        if (!mapped) return;

        const duplicateMatch = findPasswordImportMatch(mapped, activePasswords);
        previewRows.push({
          ...mapped,
          id: `bw-${Date.now()}-${index}-${Math.random().toString(16).slice(2)}`,
          date: Date.now(),
          duplicateId: duplicateMatch?.id || null,
          duplicateLabel: duplicateMatch?.title || duplicateMatch?.username || duplicateMatch?.url || '',
          action: duplicateMatch ? bitwardenDuplicateMode : 'import',
        });
      });

      if (!previewRows.length) {
        throw new Error('Não encontrei acessos para importar neste ficheiro.');
      }

      setBitwardenImportRows(previewRows);
      setBitwardenImportFileName(file.name || 'bitwarden.csv');
      setBitwardenImportError('');
      showToast('Ficheiro lido. Revê a lista antes de importar.');
    } catch (err) {
      setBitwardenImportRows([]);
      setBitwardenImportFileName('');
      setBitwardenImportError(err.message || 'Não foi possível ler o ficheiro CSV.');
    } finally {
      setBitwardenImportBusy(false);
      if (bitwardenInputRef.current) {
        bitwardenInputRef.current.value = '';
      }
    }
  };

  const updateBitwardenImportMode = (mode) => {
    setBitwardenDuplicateMode(mode);
    setBitwardenImportRows((rows) => rows.map((row) => (row.duplicateId ? { ...row, action: mode } : row)));
  };

  const updateBitwardenImportRowAction = (rowId, action) => {
    setBitwardenImportRows((rows) => rows.map((row) => (row.id === rowId ? { ...row, action } : row)));
  };

  const handleConfirmBitwardenImport = async () => {
    if (!bitwardenImportRows.length) {
      setBitwardenImportError('Seleciona primeiro um ficheiro CSV.');
      return;
    }

    setBitwardenImportBusy(true);
    setBitwardenImportError('');

    try {
      const nextPasswords = [...passwords];
      let created = 0;
      let replaced = 0;
      let ignored = 0;
      const replacedIds = new Set();

      bitwardenImportRows.forEach((row) => {
        if (row.duplicateId) {
          if (row.action === 'ignore') {
            ignored += 1;
            return;
          }

          const duplicateIndex = nextPasswords.findIndex((item) => item.id === row.duplicateId);
          // Two rows for the same saved entry: the second one is added instead of overwriting the first.
          if (duplicateIndex === -1 || replacedIds.has(row.duplicateId)) {
            created += 1;
            nextPasswords.push({
              ...row,
              id: `bw-${Date.now()}-${Math.random().toString(16).slice(2)}`,
              category: 'Other',
              date: Date.now(),
            });
            return;
          }

          // Chrome names entries after the site and has no favourites, so what is already saved is kept.
          const current = nextPasswords[duplicateIndex];
          const titleIsSite = getSiteKey(row.title) === getSiteKey(row.url);
          replacedIds.add(row.duplicateId);
          nextPasswords[duplicateIndex] = {
            ...current,
            title: titleIsSite && current.title ? current.title : row.title,
            url: row.url,
            username: row.username,
            password: row.password || current.password,
            notes: row.notes || current.notes,
            favorite: row.favorite || current.favorite,
            date: Date.now(),
          };
          replaced += 1;
          return;
        }

        nextPasswords.push({
          ...row,
          id: `bw-${Date.now()}-${Math.random().toString(16).slice(2)}`,
          category: 'Other',
          date: Date.now(),
        });
        created += 1;
      });

      const nextCategories = normalizeCategories(categories);
      setPasswords(nextPasswords);
      setCategories(nextCategories);
      sessionStorage.setItem(PASSWORDS_PENDING_CATEGORY_KEY, 'Other');
      setActiveTab('passwords');
      await syncVault({ nextCategories, nextPasswords, nextCards: cards });
      showToast(`Importados ${created} registos${replaced ? `, ${replaced} substituídos` : ''}${ignored ? `, ${ignored} ignorados` : ''}.`);
      resetBitwardenImport();
    } catch (err) {
      setBitwardenImportError(err.message || 'Não foi possível importar o ficheiro CSV.');
    } finally {
      setBitwardenImportBusy(false);
    }
  };

  const closeMasterModal = () => {
    setIsMasterModalOpen(false);
    setCurrentMasterPwd('');
    setNewMasterPwd('');
    setConfirmNewMasterPwd('');
    setMasterChangeError('');
  };

  useEffect(() => registerScreenBackHandler(() => {
    if (isMasterModalOpen) {
      closeMasterModal();
      return true;
    }
    if (panel) {
      setPanel(null);
      return true;
    }
    return false;
  }), [registerScreenBackHandler, isMasterModalOpen, panel]);

  const handleExportBackup = async () => {
    if (!backupPassword || backupPassword.length < 8) {
      setBackupError('Usa uma password de backup com pelo menos 8 caracteres.');
      return;
    }

    setIsBackupBusy(true);
    setBackupError('');

    try {
      const payload = {
        exportedAt: new Date().toISOString(),
        vaultVersion,
        categories,
        passwords,
        cards,
      };

      const encrypted = await encryptBackupPayload(payload, backupPassword);
      const blob = new Blob([JSON.stringify(encrypted, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `passvault-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast('Backup encriptado exportado.');
    } catch (err) {
      setBackupError(err.message || 'Não foi possível exportar o backup.');
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleRestoreBackupFile = async (file) => {
    if (!file) return;
    if (!backupPassword || backupPassword.length < 8) {
      setBackupError('Insere primeiro a password do backup.');
      return;
    }

    setIsBackupBusy(true);
    setBackupError('');

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const payload = parsed.v === 1 && parsed.kind === 'passvault-backup'
        ? await decryptBackupPayload(parsed, backupPassword)
        : parseLegacyBackupPayload(parsed);

      if (!payload) {
        throw new Error('O ficheiro de backup é inválido ou não é compatível com esta versão.');
      }

      const nextCategories = normalizeCategories(Array.isArray(payload.categories) ? payload.categories : DEFAULT_CATEGORIES);
      const nextPasswords = Array.isArray(payload.passwords) ? payload.passwords : [];
      const nextCards = Array.isArray(payload.cards) ? payload.cards : [];
      const nextVaultVersion = Number.isFinite(Number(payload.vaultVersion)) ? Number(payload.vaultVersion) : vaultVersion;

      setCategories(nextCategories);
      setPasswords(nextPasswords);
      setCards(nextCards);
      setVaultVersion(nextVaultVersion);
      await syncVault({
        nextCategories,
        nextPasswords,
        nextCards,
        nextVaultVersion,
      });
      showToast('Backup restaurado com sucesso.');
    } catch (err) {
      const message = err?.name === 'OperationError' || /decrypt|operationerror/i.test(err?.message || '')
        ? 'Password do backup incorrecta ou ficheiro corrompido.'
        : err.message || 'Não foi possível restaurar o backup.';
      setBackupError(message);
    } finally {
      setIsBackupBusy(false);
      if (backupInputRef.current) {
        backupInputRef.current.value = '';
      }
    }
  };

  const getBiometricRegistrationError = (err) => {
    const message = err?.message || '';
    const code = err?.code || err?.cause?.code || '';
    if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || /previously registered/i.test(message)) {
      return `${t('biometricAlreadyRegistered')} ${t('biometricAlreadyRegisteredHint')}`;
    }
    return message || 'Não foi possível registar a biometria.';
  };

  const handleChangeMasterPassword = async (e) => {
    e.preventDefault();

    if (!currentMasterPwd || !newMasterPwd || !confirmNewMasterPwd) {
      setMasterChangeError('Preenche todos os campos.');
      return;
    }

    if (newMasterPwd.length < MIN_MASTER_LENGTH) {
      setMasterChangeError(t('passwordTooShort'));
      return;
    }

    if (newMasterPwd !== confirmNewMasterPwd) {
      setMasterChangeError('As novas palavras-passe não coincidem.');
      return;
    }

    if (!masterHash || !vaultSalt) {
      setMasterChangeError('Não foi possível validar o cofre actual.');
      return;
    }
    if (!vaultKey || !vaultKeyRaw) {
      setMasterChangeError('Não foi possível encontrar a chave do cofre para re-encriptar a alteração.');
      return;
    }

    setIsChangingMaster(true);
    setMasterChangeError('');

    try {
      const currentMaterial = await deriveVaultMaterial(currentMasterPwd, vaultSalt);
      if (currentMaterial.verifier !== masterHash) {
        throw new Error('Palavra-passe mestra actual inválida.');
      }

      // Everything is re-saved under the new password, so start from exactly what the server holds.
      await syncVault({ pull: true });
      const { revision, data } = getSyncBase();
      const nextSalt = generateVaultSalt();
      const nextMaterial = await deriveVaultMaterial(newMasterPwd, nextSalt);
      const nextVaultKeyWrapMaster = await encryptVaultObject(vaultKeyRaw, nextMaterial.key);
      const encryptedPasswords = await encryptVaultArray(data.passwords, vaultKey);
      const encryptedCards = await encryptVaultArray(data.cards, vaultKey);
      const nextPasskeys = await Promise.all(passkeyCredentials.map(async (credential) => ({
        ...credential,
        wrappedMasterHash: await encryptVaultObject(nextMaterial.verifier, vaultKey),
      })));

      const migrateRes = await fetch(`${API_URL}/migrate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: userId || 'admin_vault',
          oldHash: currentMaterial.verifier,
          newHash: nextMaterial.verifier,
          salt: nextSalt,
          categories: data.categories,
          passwords: encryptedPasswords,
          cards: encryptedCards,
          vaultKeyWrapMaster: nextVaultKeyWrapMaster,
          webauthnCredentials: nextPasskeys,
          baseRevision: revision ?? undefined,
        }),
      });

      const payload = await migrateRes.json().catch(() => ({}));
      if (migrateRes.status === 409) {
        await syncVault({ pull: true });
        throw new Error('O cofre tinha alterações de outro dispositivo e já foi atualizado. Tenta outra vez.');
      }
      if (!migrateRes.ok) {
        throw new Error(payload?.error || 'Não foi possível actualizar a palavra-passe mestra.');
      }

      adoptSyncBase(payload.revision, data, nextPasskeys);
      setMasterHash(nextMaterial.verifier);
      setVaultSalt(nextSalt);
      setVaultVersion(2);
      setVaultKeyWrapMaster(nextVaultKeyWrapMaster);
      setPasskeyCredentials(nextPasskeys);
      setHasPasskeys(nextPasskeys.length > 0);
      sessionStorage.setItem('pv_master_hash', nextMaterial.verifier);
      sessionStorage.setItem('pv_vault_salt', nextSalt);
      if (IS_ANDROID_NATIVE && nativeBiometricsEnabled) {
        await writeAndroidBiometricVault({
          userId: userId || 'admin_vault',
          identifier,
          masterHash: nextMaterial.verifier,
          vaultKeyRaw,
          vaultSalt: nextSalt,
          vaultVersion: 2,
          vaultKeyWrapMaster: nextVaultKeyWrapMaster || null,
        }, getVaultStorageScope(userId, identifier));
        setNativeBiometricsEnabled(true);
        setHasPasskeys(true);
      }
      showToast(t('masterPasswordUpdated'));
      closeMasterModal();
    } catch (err) {
      setMasterChangeError(err.message || 'Não foi possível actualizar a palavra-passe mestra.');
    } finally {
      setIsChangingMaster(false);
    }
  };

  const changeAutofill = async (action) => {
    setIsAutofillBusy(true);
    setAutofillError('');
    try {
      await action();
    } catch {
      setAutofillError(t('setFillError'));
    } finally {
      setIsAutofillBusy(false);
    }
  };
  const turnAutofillOn = () => {
    if (!nativeAutofill.deviceSecure) {
      setAutofillError(t('setFillNeedsLock'));
      return;
    }
    changeAutofill(nativeAutofill.turnOn);
  };

  const handleRegisterBiometrics = async () => {
    if (!masterHash || !vaultKey || !vaultKeyRaw) {
      setBiometricError('Não foi possível preparar a biometria neste cofre.');
      return;
    }
    setIsBiometricBusy(true);
    setBiometricError('');

    try {
      if (IS_ANDROID_NATIVE) {
        await authenticateAndroidBiometrics('Confirma a biometria para desbloquear o cofre.');
        await writeAndroidBiometricVault({
          userId: userId || 'admin_vault',
          identifier,
          masterHash,
          vaultKeyRaw,
          vaultSalt,
          vaultVersion,
          vaultKeyWrapMaster: currentVaultKeyWrapMaster,
        }, getVaultStorageScope(userId, identifier));
        setNativeBiometricsEnabled(true);
        setHasPasskeys(true);
        showToast('Biometria registada.');
        return;
      }

      const label = window.prompt('Nome para esta biometria', `Passkey ${navigator.platform || 'dispositivo'}`) || 'Passkey';
      const optionsRes = await fetch(`${API_URL}/passkeys/register/options`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userId || 'admin_vault', identifier, hash: masterHash, label }),
      });

      if (!optionsRes.ok) {
        const payload = await optionsRes.json().catch(() => ({}));
        throw new Error(payload?.error || 'Não foi possível iniciar o registo biométrico.');
      }

      const optionsPayload = await optionsRes.json();
      const registrationOptions = {
        ...optionsPayload.options,
        extensions: {
          ...(optionsPayload.options?.extensions || {}),
          ...(buildPrfExtensionsForSalt(optionsPayload.prfSalt) || {}),
        },
      };

      const registrationResponse = await startRegistration({ optionsJSON: registrationOptions });
      if (!registrationResponse.clientExtensionResults?.prf?.enabled) {
        throw new Error('Este dispositivo não suportou PRF durante o registo biométrico.');
      }
      const verifyRes = await fetch(`${API_URL}/passkeys/register/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userId || 'admin_vault', identifier, hash: masterHash, response: registrationResponse }),
      });

      if (!verifyRes.ok) {
        const payload = await verifyRes.json().catch(() => ({}));
        throw new Error(payload?.error || 'Falha ao verificar o registo biométrico.');
      }

      const verifyPayload = await verifyRes.json();
      const credentialId = verifyPayload?.credential?.id;
      if (!credentialId) {
        throw new Error('Não foi possível obter a credencial biométrica criada.');
      }

      const finishOptionsRes = await fetch(`${API_URL}/passkeys/finish/options`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userId || 'admin_vault', identifier, hash: masterHash, credentialId }),
      });

      if (!finishOptionsRes.ok) {
        const payload = await finishOptionsRes.json().catch(() => ({}));
        throw new Error(payload?.error || 'Não foi possível finalizar a biometria.');
      }

      const finishOptionsPayload = await finishOptionsRes.json();
      const finishOptions = {
        ...finishOptionsPayload.options,
        extensions: {
          ...(finishOptionsPayload.options?.extensions || {}),
          ...(buildPrfExtensionsForCredentials(finishOptionsPayload.credential ? [finishOptionsPayload.credential] : []) || {}),
        },
      };

      const authenticationResponse = await startAuthentication({ optionsJSON: finishOptions });
      const prfSeed = authenticationResponse.clientExtensionResults?.prf?.results?.first;
      if (!prfSeed) {
        throw new Error('Esta credencial não devolveu PRF suficiente para guardar a chave do cofre.');
      }

      const prfKey = await importPasskeyDerivedKey(prfSeed);
      const wrappedVaultKey = await encryptVaultObject(vaultKeyRaw, prfKey);
      const wrappedMasterHash = await encryptVaultObject(masterHash, vaultKey);

      const finishVerifyRes = await fetch(`${API_URL}/passkeys/finish/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: userId || 'admin_vault',
          identifier,
          hash: masterHash,
          response: authenticationResponse,
          wrappedVaultKey,
          wrappedMasterHash,
        }),
      });

      if (!finishVerifyRes.ok) {
        const payload = await finishVerifyRes.json().catch(() => ({}));
        throw new Error(payload?.error || 'Falha ao guardar a biometria.');
      }

      const finishVerifyPayload = await finishVerifyRes.json().catch(() => ({}));
      const updatedCredential = finishVerifyPayload?.credential || {
        ...finishOptionsPayload.credential,
        wrappedVaultKey,
        wrappedMasterHash,
      };

      const nextPasskeys = [
        ...passkeyCredentials.filter((credential) => credential.id !== updatedCredential.id),
        updatedCredential,
      ];

      setPasskeyCredentials(nextPasskeys);
      setHasPasskeys(true);
      await syncVault({
        nextCategories: categories,
        nextPasswords: passwords,
        nextCards: cards,
        nextPasskeys,
        currentUserId: userId || 'admin_vault',
      });
      showToast('Biometria registada.');
    } catch (err) {
      setBiometricError(getBiometricRegistrationError(err));
    } finally {
      setIsBiometricBusy(false);
    }
  };

  const handleDisableBiometrics = async () => {
    if (!masterHash) return;
    if (!window.confirm('Desejas desactivar a biometria deste cofre?')) return;

    setIsBiometricBusy(true);
    setBiometricError('');

    try {
      if (IS_ANDROID_NATIVE) {
        await clearAndroidBiometricVault(getVaultStorageScope(userId, identifier));
        setNativeBiometricsEnabled(false);
        setHasPasskeys(passkeyCredentials.some((credential) => credential.wrappedVaultKey && credential.wrappedMasterHash));
        showToast('Biometria desactivada.');
        return;
      }

      const res = await fetch(`${API_URL}/passkeys/disable`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userId || 'admin_vault', identifier, hash: masterHash }),
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.error || 'Não foi possível desligar a biometria.');
      }

      setPasskeyCredentials([]);
      setHasPasskeys(false);
      await syncVault({
        nextCategories: categories,
        nextPasswords: passwords,
        nextCards: cards,
        nextPasskeys: [],
      });
      showToast('Biometria desactivada.');
    } catch (err) {
      setBiometricError(err.message || 'Não foi possível desligar a biometria.');
    } finally {
      setIsBiometricBusy(false);
    }
  };

  const lockNow = () => {
    setIsLocked(true);
    setMasterHash(null);
    setVaultKey(null);
    setVaultKeyRaw(null);
    setVaultKeyWrapMaster(null);
    setVaultSalt(null);
    sessionStorage.removeItem('pv_master_hash');
  };

  const openMasterModal = () => {
    setMasterChangeError('');
    setCurrentMasterPwd('');
    setNewMasterPwd('');
    setConfirmNewMasterPwd('');
    setShowMasterPwd(false);
    setIsMasterModalOpen(true);
  };

  const trashItems = [
    ...trashedPasswords.map((item) => ({ item, kind: 'password', title: item.title, detail: item.username || item.url })),
    ...trashedCards.map((item) => ({ item, kind: 'card', title: item.name, detail: `•••• ${item.number?.slice(-4) || ''}` })),
  ];
  const activeCardCount = cards.length - trashedCards.length;
  const keyButton = 'pv-key flex h-12 items-center justify-center gap-2 rounded-2xl px-4 font-semibold disabled:opacity-50';
  const primaryButton = 'pv-primary flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl px-4 font-bold text-[var(--on-primary)] disabled:opacity-60';
  const importModes = [['ignore', t('bitwardenImportIgnore')], ['replace', t('bitwardenImportReplace')]];
  const languages = [['pt', 'Português'], ['en', 'English'], ['es', 'Español']];
  const lockTimes = [[1, '1 min'], [5, '5 min'], [15, '15 min'], [30, '30 min'], [0, t('never')]];

  return (
    <div className="mx-auto max-w-5xl pb-6 animate-in fade-in">
      <h1 className="mb-4 font-display text-[28px] font-extrabold leading-tight tracking-tight text-[var(--text)] sm:text-3xl">{t('settings')}</h1>

      <section className="pv-gen-panel mb-6 flex flex-wrap items-center gap-x-3.5 gap-y-4 rounded-[28px] p-4 text-[var(--on-primary)] sm:p-5">
        <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] bg-white font-display text-2xl font-extrabold text-[#1a2328]">{(identifier || 'P').charAt(0).toUpperCase()}</span>
        <div className="min-w-0 flex-1 basis-40">
          <p className="truncate text-[17px] font-bold">{identifier || 'PassVault'}</p>
          <p className="text-[15px] font-medium">{activePasswords.length} {activePasswords.length === 1 ? t('setOnePassword') : t('passwords').toLowerCase()}, {activeCardCount} {activeCardCount === 1 ? t('setOneCard') : t('cards').toLowerCase()}</p>
        </div>
        <button type="button" onClick={lockNow} className="pv-press flex h-12 grow items-center justify-center gap-2 rounded-2xl bg-black/[0.18] px-5 font-bold shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.28)] sm:grow-0"><Lock size={18} /> {t('logout')}</button>
      </section>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <SettingsGroup title={t('setAppearance')}>
          <SettingsRow icon={Palette} label={t('theme')} detail={THEMES[theme].name} onClick={() => setPanel('theme')}>
            <span aria-hidden="true" className="flex h-7 w-11 overflow-hidden rounded-[9px] shadow-[0_0_0_1.5px_color-mix(in_srgb,var(--text)_25%,transparent)]">
              <span className="flex-1 bg-[var(--bg)]" /><span className="flex-1 bg-[var(--primary)]" />
            </span>
          </SettingsRow>
          <SettingsBlock icon={Globe} label={t('language')}>
            <SegmentedChoice name="language" options={languages} value={lang} onChange={setLang} label={t('language')} />
          </SettingsBlock>
        </SettingsGroup>

        <SettingsGroup title={t('setSecurity')} className="lg:row-span-2">
          <SettingsBlock icon={Clock} label={t('setAutoLock')} detail={t('setAutoLockHint')}>
            <SegmentedChoice name="auto-lock" options={lockTimes} value={timeoutMinutes} onChange={setTimeoutMinutes} label={t('setAutoLock')} />
          </SettingsBlock>
          <SettingsBlock icon={Fingerprint} label={t('biometricsSection')} detail={t('setBioHint')} status={hasPasskeys ? t('setBioOn') : t('setBioOff')} statusOn={hasPasskeys}>
            {biometricError && <SettingsError>{biometricError}</SettingsError>}
            <div className="flex flex-wrap gap-2.5">
              <button type="button" onClick={handleRegisterBiometrics} disabled={isBiometricBusy || !masterHash || !vaultKey || !vaultKeyRaw} className={`${keyButton} grow text-[var(--text)]`}>
                {isBiometricBusy ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />} {hasPasskeys ? t('setBioAdd') : t('registerBiometrics')}
              </button>
              {hasPasskeys && <button type="button" onClick={handleDisableBiometrics} disabled={isBiometricBusy} className={`${keyButton} grow text-[var(--danger)]`}>{t('disableBiometrics')}</button>}
            </div>
          </SettingsBlock>
          {nativeAutofill.supported && (
            <SettingsBlock icon={FileText} label={t('setFill')} detail={nativeAutofill.isOn && !nativeAutofill.selected ? t('setFillChoose') : t('setFillHint')} status={nativeAutofill.isOn && nativeAutofill.selected ? t('setFillOn') : t('setFillOff')} statusOn={nativeAutofill.isOn && nativeAutofill.selected}>
              {autofillError && <SettingsError>{autofillError}</SettingsError>}
              {nativeAutofill.isOn && nativeAutofill.selected && <p className="text-sm leading-snug text-[var(--text-muted)]">{t('setFillChrome')}</p>}
              <div className="flex flex-wrap gap-2.5">
                {!nativeAutofill.isOn && <button type="button" onClick={turnAutofillOn} disabled={isAutofillBusy} className={`${keyButton} grow text-[var(--text)]`}>{t('setFillTurnOn')}</button>}
                {nativeAutofill.isOn && !nativeAutofill.selected && <button type="button" onClick={() => changeAutofill(nativeAutofill.choose)} disabled={isAutofillBusy} className={`${keyButton} grow text-[var(--text)]`}>{t('setFillPick')}</button>}
                {nativeAutofill.isOn && <button type="button" onClick={() => changeAutofill(nativeAutofill.turnOff)} disabled={isAutofillBusy} className={`${keyButton} grow text-[var(--danger)]`}>{t('setFillTurnOff')}</button>}
              </div>
            </SettingsBlock>
          )}
          <SettingsRow icon={Key} label={t('changeMasterPassword')} detail={t('setMasterHint')} onClick={openMasterModal} />
        </SettingsGroup>

        <SettingsGroup title={t('setData')}>
          <SettingsRow icon={ShieldCheck} label={t('backupSection')} detail={t('setBackupHint')} onClick={() => { setBackupError(''); setPanel('backup'); }} />
          <SettingsRow icon={Upload} label={t('bitwardenImportSection')} detail={t('setImportHint')} onClick={() => setPanel('import')} />
          <SettingsRow icon={Trash} label={t('trashSection')} detail={trashItems.length ? `${trashItems.length} ${trashItems.length === 1 ? t('setOneItem') : t('items')}` : t('setTrashEmpty')} onClick={() => setPanel('trash')} />
        </SettingsGroup>
      </div>

      <Modal isOpen={panel === 'theme'} onClose={() => setPanel(null)} title={t('theme')}>
        <div role="radiogroup" aria-label={t('theme')} className="grid grid-cols-3 gap-x-3 gap-y-4">
          {Object.entries(THEMES).map(([key, { name, vars }]) => (
            <label key={key} className="block cursor-pointer text-center">
              <input type="radio" name="theme" checked={theme === key} onChange={() => setTheme(key)} className="peer sr-only" />
              <span aria-hidden="true" className={`relative block h-[92px] overflow-hidden rounded-[18px] p-2 text-left peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--primary)] ${theme === key ? 'outline outline-[2.5px] outline-offset-2 outline-[var(--text)]' : 'shadow-[0_0_0_1px_color-mix(in_srgb,var(--text)_18%,transparent)]'}`} style={{ background: vars['--bg'] }}>
                <span className="block h-8 rounded-[10px]" style={{ background: `linear-gradient(145deg, ${vars['--hero-from'] || vars['--primary']}, ${vars['--hero-to'] || vars['--primary-hover']})` }} />
                <span className="mt-1.5 flex h-[34px] flex-col justify-center gap-1.5 rounded-[10px] px-2" style={{ background: vars['--surface'] }}>
                  <span className="h-1.5 w-3/4 rounded-full" style={{ background: vars['--text'] }} />
                  <span className="h-1.5 w-1/2 rounded-full" style={{ background: vars['--text-muted'] }} />
                </span>
                {theme === key && <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#1a2328]"><Check size={15} strokeWidth={3} /></span>}
              </span>
              <span className={`mt-2 block text-[13px] leading-tight text-[var(--text)] ${theme === key ? 'font-bold' : 'font-medium'}`}>{name}</span>
            </label>
          ))}
        </div>
      </Modal>

      <Modal isOpen={panel === 'backup'} onClose={() => setPanel(null)} title={t('backupSection')}>
        <div className="space-y-4">
          <p className="text-[15px] text-[var(--text-muted)]">{t('backupDescription')}</p>
          <div className={FORM_GROUP}>
            <FormField label={t('backupPassword')} action={<EyeToggle shown={showBackupPwd} onToggle={() => setShowBackupPwd((value) => !value)} />}>
              <input type={showBackupPwd ? 'text' : 'password'} value={backupPassword} onChange={(e) => setBackupPassword(e.target.value)} placeholder={t('backupPasswordPlaceholder')} autoComplete="new-password" className={FORM_INPUT} />
            </FormField>
          </div>
          <p className="px-1 text-sm text-[var(--text-muted)]">{t('setBackupWarn')}</p>
          {backupError && <SettingsError>{backupError}</SettingsError>}
          <div className="space-y-2.5">
            <button type="button" onClick={handleExportBackup} disabled={isBackupBusy} className={primaryButton}>{isBackupBusy ? <Loader2 size={19} className="animate-spin" /> : <ShieldCheck size={19} />} {t('exportBackup')}</button>
            <button type="button" onClick={() => backupInputRef.current?.click()} disabled={isBackupBusy} className={`${keyButton} w-full text-[var(--text)]`}><Folder size={18} /> {t('restoreBackup')}</button>
          </div>
          <input ref={backupInputRef} type="file" accept="application/json" className="hidden" onChange={(e) => handleRestoreBackupFile(e.target.files?.[0])} />
        </div>
      </Modal>

      <Modal isOpen={panel === 'trash'} onClose={() => setPanel(null)} title={t('trashSection')}>
        <div className="space-y-4">
          <p className="text-[15px] text-[var(--text-muted)]">{t('trashDescription')}</p>
          {trashItems.length === 0 ? (
            <p className="pv-well rounded-[22px] px-4 py-8 text-center text-[var(--text-muted)]">{t('trashEmptyState')}</p>
          ) : (
            <>
              <div className={FORM_GROUP}>
                {trashItems.map(({ item, kind, title, detail }) => {
                  const daysLeft = daysUntilPurge(item);
                  return (
                    <div key={`${kind}-${item.id}`} className="py-3 pl-3.5 pr-2.5">
                      <div className="flex items-center gap-3">
                        {kind === 'password'
                          ? <EntryIcon url={item.url} icon={item.icon} title={title} tone={getCategoryTone(categories, item.category)} />
                          : <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-white" style={cardFinishStyle(getCardFinish(item.color))}><CreditCard size={20} /></span>}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-[var(--text)]">{title}</p>
                          <p className="truncate text-sm text-[var(--text-muted)]">{detail}</p>
                        </div>
                        <button type="button" onClick={() => handleDeleteForever(item.id, kind)} aria-label={`${t('trashDeleteForever')}: ${title}`} title={t('trashDeleteForever')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--danger)] hover:bg-[color-mix(in_srgb,var(--danger)_14%,transparent)]"><Trash size={19} /></button>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <span className="text-sm text-[var(--text-muted)]">{daysLeft ? `${t('setTrashDays')} ${daysLeft}` : t('setTrashToday')}</span>
                        <button type="button" onClick={() => handleRestoreTrashItem(item, kind)} className="pv-key flex h-11 items-center gap-2 rounded-[14px] px-4 text-[15px] font-semibold text-[var(--text)]">{t('trashRestore')}</button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button type="button" onClick={handleEmptyTrash} className={`${keyButton} w-full text-[var(--danger)]`}><Trash size={18} /> {t('trashEmpty')}</button>
            </>
          )}
        </div>
      </Modal>

      <Modal isOpen={panel === 'import'} onClose={() => setPanel(null)} title={t('importPanelTitle')}>
        <div className="space-y-4">
          <p className="text-[15px] text-[var(--text-muted)]">{t('bitwardenImportDescription')}</p>
          {bitwardenImportError && <SettingsError>{bitwardenImportError}</SettingsError>}
          <input ref={bitwardenInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => handleBitwardenImportFile(e.target.files?.[0])} />

          {bitwardenImportRows.length === 0 ? (
            <button type="button" onClick={() => bitwardenInputRef.current?.click()} disabled={bitwardenImportBusy} className={primaryButton}>
              {bitwardenImportBusy ? <Loader2 size={19} className="animate-spin" /> : <Upload size={19} />} {t('bitwardenImportSelect')}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => bitwardenInputRef.current?.click()} disabled={bitwardenImportBusy} className={`${keyButton} w-full text-[var(--text)]`}><FileText size={18} className="shrink-0" /> <span className="truncate">{bitwardenImportFileName || t('bitwardenImportSelect')}</span></button>
              <dl className="pv-well grid grid-cols-4 rounded-[22px] py-3 text-center">
                {[['bitwardenImportTotal', bitwardenImportSummary.total], ['bitwardenImportNew', bitwardenImportSummary.newItems], ['bitwardenImportDuplicates', bitwardenImportSummary.duplicates], ['bitwardenImportIgnored', bitwardenImportSummary.ignored]].map(([label, value]) => (
                  <div key={label} className="flex min-w-0 flex-col-reverse">
                    <dt className="truncate text-[13px] text-[var(--text-muted)]">{t(label)}</dt>
                    <dd className="font-display text-2xl font-extrabold tabular-nums text-[var(--text)]">{value}</dd>
                  </div>
                ))}
              </dl>
              {bitwardenImportSummary.duplicates > 0 && (
                <div>
                  <p className="mb-2 pl-1 text-[15px] font-semibold text-[var(--text)]">{t('bitwardenImportDuplicates')}</p>
                  <SegmentedChoice name="import-mode" options={importModes} value={bitwardenDuplicateMode} onChange={updateBitwardenImportMode} label={t('bitwardenImportDuplicates')} />
                </div>
              )}
              <div className={FORM_GROUP} role="group" aria-label={t('bitwardenImportReview')}>
                {bitwardenImportRows.map((row) => (
                  <div key={row.id} className="flex min-h-[64px] items-center gap-3 py-2 pl-3.5 pr-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-[var(--text)]">{row.title || 'Sem nome'}</p>
                      <p className="truncate text-sm text-[var(--text-muted)]">{[row.username, row.url].filter(Boolean).join(', ') || '—'}</p>
                    </div>
                    {row.duplicateId ? (
                      <select value={row.action} onChange={(e) => updateBitwardenImportRowAction(row.id, e.target.value)} aria-label={`${t('bitwardenImportDuplicates')}: ${row.title}`} className="h-11 shrink-0 rounded-[14px] bg-[var(--surface-hover)] px-3 text-[15px] font-medium text-[var(--text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]">
                        {importModes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    ) : <Check size={20} aria-label={t('bitwardenImportNew')} className="mr-2 shrink-0 text-[#46b97a]" />}
                  </div>
                ))}
              </div>
              <div className="space-y-2.5">
                <button type="button" onClick={handleConfirmBitwardenImport} disabled={bitwardenImportBusy} className={primaryButton}>{bitwardenImportBusy ? <Loader2 size={19} className="animate-spin" /> : <Check size={19} />} {t('bitwardenImportToOther')}</button>
                <button type="button" onClick={resetBitwardenImport} disabled={bitwardenImportBusy} className={`${keyButton} w-full text-[var(--text)]`}>{t('bitwardenImportClear')}</button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <Modal isOpen={isMasterModalOpen} onClose={closeMasterModal} title={t('changeMasterPassword')}>
        <form onSubmit={handleChangeMasterPassword} className="space-y-4">
          <div className={FORM_GROUP}>
            <FormField label={t('currentMasterPassword')} action={<EyeToggle shown={showMasterPwd} onToggle={() => setShowMasterPwd((value) => !value)} />}>
              <input type={showMasterPwd ? 'text' : 'password'} value={currentMasterPwd} onChange={(e) => setCurrentMasterPwd(e.target.value)} className={FORM_INPUT} required autoFocus />
            </FormField>
          </div>
          <div className={FORM_GROUP}>
            <FormField label={t('newMasterPassword')}>
              <input type={showMasterPwd ? 'text' : 'password'} value={newMasterPwd} onChange={(e) => setNewMasterPwd(e.target.value)} autoComplete="new-password" className={FORM_INPUT} required />
            </FormField>
            {newMasterPwd && <div className="px-4 py-3.5"><StrengthMeter password={newMasterPwd} /></div>}
            <FormField label={t('confirmNewMasterPassword')} action={confirmNewMasterPwd && confirmNewMasterPwd === newMasterPwd ? <Check size={20} aria-label={t('passwordsMatch')} className="mr-3 shrink-0 text-[#46b97a]" /> : null}>
              <input type={showMasterPwd ? 'text' : 'password'} value={confirmNewMasterPwd} onChange={(e) => setConfirmNewMasterPwd(e.target.value)} autoComplete="new-password" className={FORM_INPUT} required />
            </FormField>
          </div>
          <p className="flex items-start gap-2.5 px-1 text-[15px] text-[var(--text-muted)]"><Key size={18} className="mt-0.5 shrink-0 text-[var(--primary)]" /> {t('createWarning')}</p>
          {masterChangeError && <SettingsError>{masterChangeError}</SettingsError>}
          <div className="space-y-2.5">
            <button type="submit" disabled={isChangingMaster} className={primaryButton}>{isChangingMaster && <Loader2 size={19} className="animate-spin" />} {t('updateMasterPassword')}</button>
            <button type="button" onClick={closeMasterModal} className={`${keyButton} w-full text-[var(--text)]`}>{t('cancel')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ==========================================
// 5. MAIN LAYOUT
// ==========================================

const MainLayout = () => {
  const {
    activeTab,
    setActiveTab,
    t,
    setIsLocked,
    setMasterHash,
    setVaultKey,
    setVaultKeyRaw,
    setVaultKeyWrapMaster,
    setVaultSalt,
    setPasskeyCredentials,
    setHasPasskeys,
    globalSearch,
    setGlobalSearch,
    passwords,
    cards,
    categories,
    quickCreate,
    setQuickCreate,
    quickEdit,
    setQuickEdit,
    triggerScreenBackHandler,
  } = useContext(AppContext);
  const globalTerms = useMemo(() => splitSearchTerms(globalSearch), [globalSearch]);

  useEffect(() => {
    const nextTab = resolveGlobalSearchTab({
      terms: globalTerms,
      passwords,
      cards,
      categories,
      activeTab,
    });

    if (nextTab && nextTab !== activeTab) {
      setActiveTab(nextTab);
    }
  }, [activeTab, cards, categories, globalTerms, passwords, setActiveTab]);

  const [addOpen, setAddOpen] = useState(false);

  const navItems = [
    { id: 'dashboard', label: t('dashboard') },
    { id: 'passwords', label: t('passwords') },
    { id: 'cards', label: t('cards') },
    { id: 'generator', label: t('generator') },
    { id: 'settings', label: t('settings') },
  ];
  // Mobile dock: five equal slots, with the add button in the middle one.
  const dockItems = navItems.filter((item) => item.id !== 'settings');
  const dockIndex = dockItems.findIndex((item) => item.id === activeTab);
  const passwordCount = passwords.filter((item) => !isTrashedVaultEntry(item)).length;
  const dockSlot = dockIndex >= 2 ? dockIndex + 1 : dockIndex;

  const handleLock = () => {
    setIsLocked(true);
    setMasterHash(null);
    setVaultKey(null);
    setVaultKeyRaw(null);
    setVaultKeyWrapMaster(null);
    setVaultSalt(null);
    sessionStorage.removeItem('pv_master_hash');
  };

  useEffect(() => {
    if (!IS_ANDROID_NATIVE || PREVIEW_MODE) return undefined;

    let isActive = true;
    let listenerHandle = null;

    const registerBackButton = async () => {
      listenerHandle = await CapacitorApp.addListener('backButton', () => {
        if (addOpen) {
          setAddOpen(false);
          return;
        }
        if (quickCreate) {
          setQuickCreate(null);
          return;
        }
        if (quickEdit) {
          setQuickEdit(null);
          return;
        }
        if (triggerScreenBackHandler()) {
          return;
        }
        if (activeTab !== 'dashboard') {
          setActiveTab('dashboard');
          return;
        }
        CapacitorApp.exitApp();
      });

      if (!isActive && listenerHandle) {
        await listenerHandle.remove();
      }
    };

    registerBackButton().catch((error) => {
      console.error('Falha ao registar back button Android:', error);
    });

    return () => {
      isActive = false;
      if (listenerHandle) {
        listenerHandle.remove();
      }
    };
  }, [activeTab, addOpen, quickCreate, quickEdit, setActiveTab, setQuickCreate, setQuickEdit, triggerScreenBackHandler]);

  return (
    <div className="pv-shell flex h-[100dvh] bg-[var(--bg)] text-[var(--text)] overflow-hidden font-sans">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-64 shrink-0 overflow-y-auto overscroll-contain bg-[var(--surface)]">
        <div className="flex items-center gap-3 px-6 py-6">
          <AppLogo />
          <span className="font-display text-[21px] font-extrabold text-[var(--text)]">PassVault</span>
        </div>
        <div className="px-4 pb-2">
          <SearchBox value={globalSearch} onChange={setGlobalSearch} placeholder={t('searchVault')} className="!h-12" />
        </div>
        <nav className="flex-1 shrink-0 basis-auto px-4 space-y-1 mt-4">
          {navItems.map(item => (
            <button key={item.id} onClick={() => setActiveTab(item.id)} className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl transition-all ${activeTab === item.id ? 'bg-[var(--surface-hover)] text-[var(--text)]' : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'}`}>
              <BarIcon name={item.id} size={26} dim={activeTab !== item.id} />
              <span className="font-medium">{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="p-4 border-t border-[var(--border)]">
          <button onClick={handleLock} className="w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-[var(--text-muted)] hover:bg-[var(--danger)]/10 hover:text-[var(--danger)] transition-all">
            <BarIcon name="lock" size={26} dim />
            <span className="font-medium">{t('logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex min-w-0 min-h-0 flex-col h-full relative">
        {/* Mobile Header */}
        <header className="sticky top-0 z-20 flex items-center gap-2.5 bg-[var(--bg)] pl-4 pr-2 pt-2 md:hidden">
          <AppLogo />
          {activeTab === 'passwords' ? (
            <h1 className="flex min-w-0 flex-1 items-baseline gap-2 font-display text-[22px] font-extrabold tracking-tight text-[var(--text)]"><span className="truncate">{t('passwords')}</span> <span className="font-sans text-[15px] font-medium tabular-nums tracking-normal text-[var(--text-muted)]">{passwordCount}</span></h1>
          ) : <span className="flex-1 font-display text-xl font-extrabold text-[var(--text)]">PassVault</span>}
          <button type="button" onClick={() => setActiveTab('settings')} aria-label={t('settings')} aria-current={activeTab === 'settings' ? 'page' : undefined} className={`${ICON_BUTTON} ${activeTab === 'settings' ? 'bg-[var(--surface-hover)]' : ''}`}><BarIcon name="settings" size={29} /></button>
          <button type="button" onClick={handleLock} aria-label={t('logout')} className={ICON_BUTTON}><BarIcon name="lock" size={29} /></button>
        </header>

        <div className="md:hidden px-4 pt-1">
          <SearchBox value={globalSearch} onChange={setGlobalSearch} placeholder={t('searchVault')} className="!h-12 !rounded-[17px]" />
        </div>

        <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 md:p-8 md:pb-12 ${activeTab === 'passwords' || activeTab === 'cards' ? '!pb-0 md:!pb-12' : 'pb-40'} ${activeTab === 'passwords' ? '!pt-2 md:!pt-8' : ''}`}>
          {activeTab === 'dashboard' && <Dashboard />}
          {activeTab === 'passwords' && <PasswordManager />}
          {activeTab === 'cards' && <CardManager />}
          {activeTab === 'generator' && <PasswordGenerator />}
          {activeTab === 'settings' && <SettingsScreen />}
        </div>

        {/* Mobile Bottom Nav */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[calc(5.5rem+env(safe-area-inset-bottom,0px))] bg-gradient-to-t from-[var(--bg)] from-25% to-transparent md:hidden" />
        <nav aria-label="PassVault" className="pv-dock fixed inset-x-3 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))] z-30 mx-auto max-w-md rounded-[24px] p-1 md:hidden">
          <div className="relative grid grid-cols-5">
            <span
              aria-hidden="true"
              className="pv-dock-indicator absolute inset-y-0 left-0 w-1/5 rounded-[20px]"
              style={{ transform: `translateX(${Math.max(dockSlot, 0) * 100}%)`, opacity: dockSlot < 0 ? 0 : 1 }}
            />
            {dockItems.map((item, index) => (
              <React.Fragment key={item.id}>
                {index === 2 && (
                  <button type="button" onClick={() => setAddOpen(true)} aria-label={t('quickActions')} className="pv-dock-add relative flex h-11 w-[52px] items-center justify-center self-center justify-self-center rounded-[16px] text-[var(--on-primary)]">
                    <Plus size={26} strokeWidth={2.6} />
                  </button>
                )}
                <button type="button" onClick={() => setActiveTab(item.id)} aria-current={activeTab === item.id ? 'page' : undefined} className={`relative flex h-12 min-w-0 flex-col items-center justify-center gap-px whitespace-nowrap rounded-[20px] transition-colors duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)] ${activeTab === item.id ? 'text-[color-mix(in_srgb,var(--primary)_68%,var(--text))]' : 'text-[var(--text-muted)]'}`}>
                  <BarIcon name={item.id} size={28} dim={activeTab !== item.id} />
                  <span className="text-[11.5px] font-semibold tracking-tight">{item.label}</span>
                </button>
              </React.Fragment>
            ))}
          </div>
        </nav>
      </main>
      <Modal isOpen={addOpen} onClose={() => setAddOpen(false)} title={t('quickActions')}>
        <div className="space-y-2.5">
          <Button type="button" onClick={() => { setAddOpen(false); setQuickCreate('password'); }} className="h-[52px] w-full gap-3"><BarIcon name="passwords" size={30} />{t('addPassword')}</Button>
          <Button type="button" variant="secondary" onClick={() => { setAddOpen(false); setQuickCreate('card'); }} className="h-[52px] w-full gap-3"><BarIcon name="cards" size={28} />{t('addCard')}</Button>
        </div>
      </Modal>
      <GlobalQuickCreateModals />
      <GlobalQuickEditModals />
    </div>
  );
};

const AppContent = () => {
  const { isLocked } = useContext(AppContext);
  if (PREVIEW_MODE) return <MainLayout />;
  return isLocked ? <AuthScreen /> : <MainLayout />;
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}

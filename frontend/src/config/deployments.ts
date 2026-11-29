import type { Address, Hex } from 'viem';

export type DeploymentId = 'sepolia-real' | 'sepolia-mock';

export type Deployment = {
  id: DeploymentId;
  label: string;
  shortLabel: string;
  chainId: 11155111;
  network: 'Sepolia';
  poolManager: Address;
  token0: { address: Address; symbol: string; decimals: number };
  token1: { address: Address; symbol: string; decimals: number };
  oracle: Address;
  oracleKind: 'chainlink' | 'mock';
  feeds?: { feed0: Address; feed1: Address; inverted: boolean };
  hook: Address;
  vault: Address;
  poolId: Hex;
  curator: Address;
  deployedAtBlock: number;
  warning?: string;
};

export const deployments: Record<DeploymentId, Deployment> = {
  'sepolia-real': {
    id: 'sepolia-real',
    label: 'Sepolia · WBTC / WETH · Chainlink',
    shortLabel: 'Real / Chainlink',
    chainId: 11155111,
    network: 'Sepolia',
    poolManager: '0xE03A1074c86CFeDd5C142C4F04F1a1536e203543',
    token0: {
      address: '0xC2C1d50Ce80C7418bB39A5eaF073E3870e2AbC7F',
      symbol: 'WBTC',
      decimals: 8,
    },
    token1: {
      address: '0xf6081C62c44e85A025101c99FB9f74Afc36B23CA',
      symbol: 'WETH',
      decimals: 18,
    },
    oracle: '0x8AA0FADa23FD0033fB1033E172EA73Bb063CF2fb',
    oracleKind: 'chainlink',
    feeds: {
      feed0: '0x1b44F3514812d835EB1BDB0acB33d3fA3351Ee43',
      feed1: '0x694AA1769357215DE4FAC081bf1f309aDC325306',
      inverted: false,
    },
    hook: '0x20dA682b04fe736183Ec07E5d399C42493559840',
    vault: '0x9126fA7f8033171aDe446b885Edb20269f47a797',
    poolId: '0x026b719c834d603dae24ee5178fc4e024fc0cf6ad5ab9b8f90437a3e8c72c901',
    curator: '0xF554609524Ae96f40dBC06414d409b4ddeeB1980',
    deployedAtBlock: 12235045,
  },
  'sepolia-mock': {
    id: 'sepolia-mock',
    label: 'Sepolia · Mock tokens · QA deployment',
    shortLabel: 'Mock / QA',
    chainId: 11155111,
    network: 'Sepolia',
    poolManager: '0xE03A1074c86CFeDd5C142C4F04F1a1536e203543',
    token0: {
      address: '0xb351804aB512aAb8DeB3C8d0913423bDBA12d5AF',
      symbol: 'MT0',
      decimals: 18,
    },
    token1: {
      address: '0xC126556e3e2a103e746a42dD2823f26fc304b269',
      symbol: 'MT1',
      decimals: 18,
    },
    oracle: '0xAdD1FdDCf8e76DB915c98C3D40F495Bf640B7fc7',
    oracleKind: 'mock',
    hook: '0xF998623D8310A3e2426c6263C1fb5ed7d3dE5840',
    vault: '0xa24517426f31eEE46df791F8F6b7649D53B4a0Df',
    poolId: '0xb6b966c08ad808cbc5f6f240906eab096268acccff59b25200564838810e3f94',
    curator: '0xF554609524Ae96f40dBC06414d409b4ddeeB1980',
    deployedAtBlock: 12234908,
    warning: 'Mock deployment. Use only for negative-path QA and demos.',
  },
};

export const defaultDeploymentId: DeploymentId = 'sepolia-real';

export function getDeployment(id: DeploymentId): Deployment {
  return deployments[id];
}

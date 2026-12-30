import { DRIVE_FOLDER_PATHS } from '../types/database.types.ts';
import { DriveApiError, UnauthorizedError } from '../repositories/errors.ts';
import { envService } from './env.service.ts';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveFileMetadata {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  version?: string;
  md5Checksum?: string;
  modifiedTime?: string;
  createdTime?: string;
  parents?: string[];
  webViewLink?: string;
}

export interface DriveAboutUser {
  displayName?: string;
  emailAddress?: string;
  photoLink?: string;
}

export interface DriveAboutResponse {
  user?: DriveAboutUser;
  storageQuota?: {
    limit?: string;
    usage?: string;
    usageInDrive?: string;
    usageInDriveTrash?: string;
  };
}

export interface DriveStructureSummary {
  rootFolderName: string;
  initialized: boolean;
  rootFolderId: string | null;
  folders: Record<string, string>;
  missingFolders: string[];
  dbFile: DriveFileMetadata | null;
  schemaFile: DriveFileMetadata | null;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export class GoogleDriveService {
  private readonly accessToken: string;

  constructor(accessToken: string) {
    if (!accessToken || accessToken.trim().length === 0) {
      throw new UnauthorizedError('Google Drive access token is missing');
    }
    this.accessToken = accessToken.trim();
  }

  private async request(
    url: string,
    init: RequestInit = {},
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.accessToken}`);

    const response = await fetch(url, {
      ...init,
      headers,
    });

    if (response.status === 401) {
      throw new UnauthorizedError(
        'Google Drive access token expired or invalid. Please sign in again.',
      );
    }

    if (!response.ok) {
      let message = `Google Drive API error (${response.status})`;
      let apiDetails: Record<string, unknown> | undefined;
      try {
        const body = (await response.json()) as {
          error?: { message?: string; status?: string; errors?: unknown[] };
        };
        if (body?.error?.message) {
          message = body.error.message;
        }
        apiDetails = {
          status: response.status,
          googleStatus: body?.error?.status,
          errors: body?.error?.errors,
        };
      } catch {
        const text = await response.text().catch(() => '');
        if (text) apiDetails = { status: response.status, body: text.slice(0, 300) };
      }
      throw new DriveApiError(message, response.status, apiDetails);
    }

    return response;
  }

  async getAbout(): Promise<DriveAboutResponse> {
    const url = `${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress,photoLink),storageQuota(limit,usage,usageInDrive,usageInDriveTrash)`;
    const res = await this.request(url);
    return (await res.json()) as DriveAboutResponse;
  }

  async listFiles(
    query: string,
    fields = 'files(id,name,mimeType,size,version,md5Checksum,modifiedTime,createdTime,parents,webViewLink)',
    pageSize = 100,
    orderBy = 'name',
  ): Promise<DriveFileMetadata[]> {
    const params = new URLSearchParams({
      q: query,
      fields,
      pageSize: String(Math.min(Math.max(pageSize, 1), 1000)),
      orderBy,
      spaces: 'drive',
    });
    const res = await this.request(`${DRIVE_API_BASE}/files?${params.toString()}`);
    const data = (await res.json()) as { files?: DriveFileMetadata[] };
    return data.files ?? [];
  }

  async getFileMetadata(fileId: string): Promise<DriveFileMetadata> {
    const fields =
      'id,name,mimeType,size,version,md5Checksum,modifiedTime,createdTime,parents,webViewLink';
    const res = await this.request(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(fields)}`,
    );
    return (await res.json()) as DriveFileMetadata;
  }

  async findFolderByName(name: string, parentId?: string): Promise<DriveFileMetadata | null> {
    const parts = [
      `mimeType = '${FOLDER_MIME}'`,
      `name = '${escapeDriveQueryValue(name)}'`,
      'trashed = false',
    ];
    if (parentId) {
      parts.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
    } else {
      parts.push(`'root' in parents`);
    }
    const files = await this.listFiles(parts.join(' and '), undefined, 10, 'createdTime');
    return files[0] ?? null;
  }

  async findFileByName(name: string, parentId: string): Promise<DriveFileMetadata | null> {
    const query = [
      `name = '${escapeDriveQueryValue(name)}'`,
      `'${escapeDriveQueryValue(parentId)}' in parents`,
      `mimeType != '${FOLDER_MIME}'`,
      'trashed = false',
    ].join(' and ');
    const files = await this.listFiles(query, undefined, 10, 'modifiedTime desc');
    return files[0] ?? null;
  }

  async createFolder(name: string, parentId?: string): Promise<DriveFileMetadata> {
    const metadata: Record<string, unknown> = {
      name,
      mimeType: FOLDER_MIME,
    };
    if (parentId) {
      metadata.parents = [parentId];
    }

    const res = await this.request(`${DRIVE_API_BASE}/files?fields=id,name,mimeType,parents,webViewLink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    });
    return (await res.json()) as DriveFileMetadata;
  }

  async ensureFolder(name: string, parentId?: string): Promise<{ folder: DriveFileMetadata; created: boolean }> {
    const existing = await this.findFolderByName(name, parentId);
    if (existing) {
      return { folder: existing, created: false };
    }
    const created = await this.createFolder(name, parentId);
    return { folder: created, created: true };
  }

  async ensureFolderPath(rootFolderId: string, folderPath: string): Promise<string> {
    const segments = folderPath.split('/').filter(Boolean);
    let currentParentId = rootFolderId;
    for (const seg of segments) {
      const { folder } = await this.ensureFolder(seg, currentParentId);
      currentParentId = folder.id;
    }
    return currentParentId;
  }

  private async findFolderByNameOrId(nameOrId: string): Promise<DriveFileMetadata | null> {
    const byName = await this.findFolderByName(nameOrId);
    if (byName) return byName;
    if (/^[a-zA-Z0-9_-]{20,60}$/.test(nameOrId)) {
      try {
        const meta = await this.getFileMetadata(nameOrId);
        if (meta && meta.mimeType === FOLDER_MIME) {
          return meta;
        }
      } catch {
        // Not a readable Drive folder ID; continue fallback checks
      }
    }
    return null;
  }

  async inspectPlatformStructure(): Promise<DriveStructureSummary> {
    const primaryRootName = envService.getDriveRootFolderName();
    let rootFolderName = primaryRootName;
    let rootFolder = await this.findFolderByNameOrId(primaryRootName);

    if (!rootFolder) {
      const fallbacks = [
        process.env.GOOGLE_DRIVE_ROOT_FOLDER_NAME?.trim(),
        'AD_PLATFORM',
      ].filter(
        (name, idx, arr): name is string =>
          Boolean(name) && name !== primaryRootName && arr.indexOf(name) === idx,
      );
      for (const candidate of fallbacks) {
        const found = await this.findFolderByNameOrId(candidate);
        if (found) {
          rootFolder = found;
          rootFolderName = found.name || candidate;
          break;
        }
      }
    }

    if (!rootFolder) {
      return {
        rootFolderName: primaryRootName,
        initialized: false,
        rootFolderId: null,
        folders: {},
        missingFolders: [...DRIVE_FOLDER_PATHS],
        dbFile: null,
        schemaFile: null,
      };
    }

    const folders: Record<string, string> = { '': rootFolder.id };
    const missingFolders: string[] = [];

    for (const relPath of DRIVE_FOLDER_PATHS) {
      const parts = relPath.split('/');
      const name = parts[parts.length - 1];
      const parentPath = parts.slice(0, -1).join('/');
      const parentId = folders[parentPath];
      if (!parentId) {
        missingFolders.push(relPath);
        continue;
      }
      const found = await this.findFolderByName(name, parentId);
      if (found) {
        folders[relPath] = found.id;
      } else {
        missingFolders.push(relPath);
      }
    }

    const databaseFolderId = folders['database'];
    const dbFile = databaseFolderId
      ? await this.findFileByName('db.json', databaseFolderId)
      : null;
    const schemaFile = databaseFolderId
      ? await this.findFileByName('schema.json', databaseFolderId)
      : null;

    delete folders[''];

    return {
      rootFolderName,
      initialized: missingFolders.length === 0 && Boolean(dbFile),
      rootFolderId: rootFolder.id,
      folders,
      missingFolders,
      dbFile,
      schemaFile,
    };
  }

  async initializePlatformFolders(): Promise<{
    rootFolderId: string;
    folders: Record<string, string>;
    createdFolders: string[];
  }> {
    const rootFolderName = envService.getDriveRootFolderName();
    const createdFolders: string[] = [];
    const rootRes = await this.ensureFolder(rootFolderName);
    if (rootRes.created) createdFolders.push(rootFolderName);

    const folders: Record<string, string> = { '': rootRes.folder.id };

    for (const relPath of DRIVE_FOLDER_PATHS) {
      const parts = relPath.split('/');
      const name = parts[parts.length - 1];
      const parentPath = parts.slice(0, -1).join('/');
      const parentId = folders[parentPath] ?? rootRes.folder.id;
      const ensured = await this.ensureFolder(name, parentId);
      folders[relPath] = ensured.folder.id;
      if (ensured.created) {
        createdFolders.push(`${rootFolderName}/${relPath}`);
      }
    }

    delete folders[''];

    return {
      rootFolderId: rootRes.folder.id,
      folders,
      createdFolders,
    };
  }

  async downloadFileText(fileId: string): Promise<string> {
    const res = await this.request(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    );
    return await res.text();
  }

  async uploadFileMultipart(params: {
    name: string;
    mimeType: string;
    parentId: string;
    content: Buffer | string;
    existingFileId?: string;
  }): Promise<DriveFileMetadata> {
    const boundary = `ad_platform_boundary_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const metadata: Record<string, unknown> = {
      name: params.name,
      mimeType: params.mimeType,
    };
    if (!params.existingFileId) {
      metadata.parents = [params.parentId];
    }

    const contentBuffer = Buffer.isBuffer(params.content)
      ? params.content
      : Buffer.from(params.content, 'utf8');

    const head = Buffer.from(
      `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: ${params.mimeType}\r\n\r\n`,
      'utf8',
    );
    const tail = Buffer.from(`\r\n--${boundary}--`, 'utf8');
    const body = Buffer.concat([head, contentBuffer, tail]);

    const fields =
      'id,name,mimeType,size,version,md5Checksum,modifiedTime,createdTime,parents,webViewLink';
    const url = params.existingFileId
      ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(params.existingFileId)}?uploadType=multipart&fields=${encodeURIComponent(fields)}`
      : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=${encodeURIComponent(fields)}`;

    const res = await this.request(url, {
      method: params.existingFileId ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: new Uint8Array(body),
    });

    return (await res.json()) as DriveFileMetadata;
  }

  async deleteFile(fileId: string): Promise<void> {
    await this.request(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
  }

  async listFolderContents(folderId: string): Promise<DriveFileMetadata[]> {
    const query = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`;
    return await this.listFiles(query, undefined, 200, 'folder,name');
  }
}

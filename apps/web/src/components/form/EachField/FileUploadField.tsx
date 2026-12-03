import { Flex, Text } from "@radix-ui/themes";
import {
	type AllowedMimeType,
	allowedMimeTypes,
	buildFileAcceptAttribute,
	buildFileTypesLabel,
	isStreamable,
	resolveFileMimeType,
} from "@sos26/shared";
import { IconFileSearch, IconX } from "@tabler/icons-react";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import FilePreviewDialog from "@/components/filePreview/FilePreviewDialog";
import type { UploadedFileValue } from "@/components/form/type";
import { Button, IconButton } from "@/components/primitives";
import {
	downloadFile,
	fetchFile,
	releasePreviewFile,
	requestPreviewUrl,
} from "@/lib/api/files";
import styles from "./FileUploadField.module.scss";

type FileUploadProps = {
	label: string;
	value?: File[];
	uploadedFiles?: UploadedFileValue[];
	onChange: (files: File[]) => void;
	required?: boolean;
	disabled?: boolean;
	minFiles?: number;
	maxFiles?: number;
	allowedMimeTypes?: AllowedMimeType[];
	error?: string;
	"aria-label"?: string;
	onDeleteUploadedFile?: (file: UploadedFileValue) => void;
};

function buildCountPart(
	selectedCount: number,
	minFiles?: number,
	maxFiles?: number
): string | null {
	if (selectedCount === 0) {
		if (minFiles !== undefined && maxFiles !== undefined) {
			if (minFiles === maxFiles) return `${minFiles}個`;
			return `${minFiles}〜${maxFiles}個`;
		}
		if (maxFiles !== undefined) return `最大${maxFiles}個`;
		if (minFiles !== undefined) return `最低${minFiles}個`;
		return null;
	}
	if (minFiles !== undefined && maxFiles !== undefined) {
		if (minFiles === maxFiles)
			return `選択中 ${selectedCount}個 (${minFiles}個)`;
		return `選択中 ${selectedCount}個 (${minFiles}〜${maxFiles}個)`;
	}
	if (maxFiles !== undefined) {
		return `選択中 ${selectedCount}個 / 最大${maxFiles}個`;
	}
	if (minFiles !== undefined) {
		return `選択中 ${selectedCount}個 / 最低${minFiles}個`;
	}
	return null;
}

function buildHelperText(
	selectedCount: number,
	minFiles?: number,
	maxFiles?: number,
	allowedTypes?: AllowedMimeType[]
): string | null {
	const countPart = buildCountPart(selectedCount, minFiles, maxFiles);
	const fileTypesLabel = allowedTypes
		? buildFileTypesLabel(allowedTypes)
		: null;

	if (countPart && fileTypesLabel) {
		return `${countPart} / ${fileTypesLabel}`;
	}
	return countPart ?? fileTypesLabel ?? null;
}

function processFileSelection(
	addedFiles: File[],
	currentFiles: File[],
	maxFiles?: number,
	allowedTypes?: AllowedMimeType[]
): { filesToSet: File[] | null; error: string | null } {
	const acceptedSet = new Set<string>(allowedTypes ?? allowedMimeTypes);
	const valid = addedFiles.filter(f => acceptedSet.has(resolveFileMimeType(f)));
	const hasInvalid = valid.length < addedFiles.length;
	const fileTypesLabel = buildFileTypesLabel(allowedTypes);

	if (hasInvalid && valid.length === 0) {
		return {
			filesToSet: null,
			error: `対応していないファイル形式です（${fileTypesLabel}）`,
		};
	}

	const merged = [...currentFiles, ...valid];
	if (maxFiles !== undefined && merged.length > maxFiles) {
		return {
			filesToSet: merged.slice(0, maxFiles),
			error: hasInvalid
				? `対応していないファイル形式です（${fileTypesLabel}）`
				: `${maxFiles}個以内で添付してください`,
		};
	}

	return {
		filesToSet: merged,
		error: hasInvalid
			? `対応していないファイル形式です（${fileTypesLabel}）`
			: null,
	};
}

export function FileUploadField({
	label,
	value = [],
	uploadedFiles = [],
	onChange,
	required,
	disabled,
	minFiles,
	maxFiles,
	allowedMimeTypes: allowedTypes,
	error,
	"aria-label": ariaLabel,
	onDeleteUploadedFile,
}: FileUploadProps) {
	const id = useId();
	const inputRef = useRef<HTMLInputElement>(null);
	const [selectionError, setSelectionError] = useState<string | null>(null);
	const [previewFile, setPreviewFile] = useState<File | null>(null);
	const [previewedUploadedFile, setPreviewedUploadedFile] =
		useState<UploadedFileValue | null>(null);
	const [streamingUrl, setStreamingUrl] = useState<string | null>(null);
	const [open, setOpen] = useState(false);
	const [loadingFileId, setLoadingFileId] = useState<string | null>(null);

	const sortedUploadedFiles = useMemo(
		() => uploadedFiles.slice().sort((a, b) => a.sortOrder - b.sortOrder),
		[uploadedFiles]
	);
	const previewLabel = ariaLabel ?? (label || "ファイル");

	const computedAccept = buildFileAcceptAttribute(allowedTypes);

	const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const addedFiles = Array.from(e.target.files ?? []);
		const result = processFileSelection(
			addedFiles,
			value,
			maxFiles,
			allowedTypes
		);
		setSelectionError(result.error);
		if (result.filesToSet) {
			onChange(result.filesToSet);
		}
		e.currentTarget.value = "";
	};

	const handleButtonClick = (e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();

		// 次のフレームで開くことで、Radix のイベント処理を回避する
		requestAnimationFrame(() => {
			inputRef.current?.click();
		});
	};

	const handlePendingFilePreview = (file: File) => {
		setPreviewFile(file);
		setPreviewedUploadedFile(null);
		setStreamingUrl(null);
		setOpen(true);
	};

	const handleUploadedFilePreview = async (file: UploadedFileValue) => {
		setPreviewFile(null);
		setStreamingUrl(null);
		setOpen(true);
		setLoadingFileId(file.id);
		try {
			const ext = file.fileName.split(".").pop()?.toLowerCase() ?? "";
			if (isStreamable(ext)) {
				const { previewUrl } = await requestPreviewUrl(file.id);
				setStreamingUrl(previewUrl);
				setPreviewFile(null);
			} else {
				const fetchedFile = await fetchFile(
					file.id,
					file.fileName,
					file.mimeType,
					file.isPublic
				);
				setPreviewFile(fetchedFile);
				setStreamingUrl(null);
			}
			setPreviewedUploadedFile(file);
		} catch {
			toast.error("ファイルの取得に失敗しました");
			setOpen(false);
		} finally {
			setLoadingFileId(current => (current === file.id ? null : current));
		}
	};

	const handleDownload = useCallback(() => {
		if (!previewedUploadedFile) {
			return;
		}

		downloadFile(
			previewedUploadedFile.id,
			previewedUploadedFile.fileName
		).catch(() => toast.error("ファイルのダウンロードに失敗しました"));
	}, [previewedUploadedFile]);

	const previewItems = [
		...value.map((file, index) => ({
			key: `${file.name}:${file.size}:${file.lastModified}`,
			name: file.name,
			disabled: false,
			onClick: () => handlePendingFilePreview(file),
			onDelete: () => {
				const newFiles = value.filter((_, i) => i !== index);
				onChange(newFiles);
			},
		})),
		...sortedUploadedFiles.map(file => ({
			key: file.id,
			name: file.fileName,
			disabled: loadingFileId === file.id,
			onClick: () => {
				void handleUploadedFilePreview(file);
			},
			onDelete: onDeleteUploadedFile
				? () => onDeleteUploadedFile(file)
				: undefined,
		})),
	];

	const helperText = buildHelperText(
		previewItems.length,
		minFiles,
		maxFiles,
		allowedTypes
	);

	const fileList = (() => {
		if (previewItems.length > 0) {
			return (
				<Flex direction="column">
					{previewItems.map(item => (
						<Flex key={item.key} align="center" gap="1">
							<Text size="3">{item.name}</Text>
							<IconButton
								size="1"
								aria-label={`${previewLabel}「${item.name}」をプレビュー`}
								disabled={item.disabled}
								onClick={item.onClick}
							>
								<IconFileSearch size={20} />
							</IconButton>
							{item.onDelete && (
								<IconButton
									size="1"
									intent="danger"
									aria-label={`${previewLabel}「${item.name}」を削除`}
									disabled={item.disabled || !!disabled}
									onClick={item.onDelete}
								>
									<IconX size={20} />
								</IconButton>
							)}
						</Flex>
					))}
				</Flex>
			);
		}
		if (!disabled) {
			return <Text size="2">選択されていません</Text>;
		}
		return null;
	})();

	return (
		<div className={styles.container}>
			<Text as="label" size="2" weight="medium" htmlFor={id}>
				{label}
				{required && <span aria-hidden="true"> *</span>}
			</Text>

			<div className={styles.fileLabel}>
				<input
					id={id}
					ref={inputRef}
					type="file"
					multiple
					accept={computedAccept}
					className={styles.fileInput}
					required={required}
					onChange={handleFileChange}
					disabled={disabled}
				/>
				<Button
					intent="secondary"
					onClick={handleButtonClick}
					disabled={disabled}
				>
					ファイルを選択
				</Button>
			</div>
			{helperText && (
				<Text size="2" color="gray">
					{helperText}
				</Text>
			)}
			{(selectionError ?? error) && (
				<Text size="2" color="red">
					{selectionError ?? error}
				</Text>
			)}
			{fileList}
			<FilePreviewDialog
				file={previewFile}
				streamingUrl={streamingUrl}
				fileName={previewedUploadedFile?.fileName ?? previewFile?.name}
				open={open}
				onOpenChange={nextOpen => {
					if (!nextOpen && previewedUploadedFile) {
						releasePreviewFile(previewedUploadedFile.id);
					}
					setOpen(nextOpen);
				}}
				onDownload={previewedUploadedFile ? handleDownload : undefined}
				loading={loadingFileId !== null && !previewFile && !streamingUrl}
			/>
		</div>
	);
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGES } from '../constants';

// Selected photos + object-URL previews, validated against the backend's upload
// rules (type, 5MB each, max 4). Additional picks are appended, not replaced.
export default function useImagePicker() {
  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [error, setError] = useState('');
  const filesRef = useRef(files);
  filesRef.current = files;

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  const add = useCallback((e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const problems = [];
    const valid = picked.filter((file) => {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        problems.push(`${file.name}: only JPG, PNG or WEBP`);
        return false;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        problems.push(`${file.name}: larger than 5MB`);
        return false;
      }
      return true;
    });
    const next = [...filesRef.current, ...valid];
    if (next.length > MAX_IMAGES) problems.push(`Only the first ${MAX_IMAGES} photos are kept`);
    setFiles(next.slice(0, MAX_IMAGES));
    setError(problems.join('. '));
  }, []);

  const remove = useCallback((index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setError('');
  }, []);

  const reset = useCallback(() => {
    setFiles([]);
    setError('');
  }, []);

  return useMemo(
    () => ({ files, previews, error, add, remove, reset }),
    [files, previews, error, add, remove, reset]
  );
}

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useSearchParamState(param = 'search') {
  const [searchParams] = useSearchParams();
  const searchParam = searchParams.get(param) || '';
  const [value, setValue] = useState(searchParam);

  useEffect(() => {
    setValue(searchParam);
  }, [searchParam]);

  return [value, setValue] as const;
}

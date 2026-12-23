CREATE INDEX site_onizleme_isleri ON is_kuyrugu(id DESC) WHERE tur = 'site_derle';
CREATE UNIQUE INDEX site_surum_kimligi ON is_kuyrugu(json_extract(yuk, '$.surum'))
    WHERE tur = 'site_derle';

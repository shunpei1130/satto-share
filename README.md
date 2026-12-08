# さっと共有

スマホとPCで同じ共有用URLを開いて、テキストやファイルを一時共有するページです。ファイルは1件4 MBまで。共有内容は投稿から24時間で閲覧できなくなり、期限切れのデータはバックエンドの日次処理で削除されます。

- GitHub Pagesは `main` ブランチの `/docs` を公開します。
- `backend` はVercel Functionsです。非公開のVercel Blobを接続し、`BLOB_READ_WRITE_TOKEN`、`SITE_ORIGIN`、`SHARE_KEY_SHA256`、`CRON_SECRET` を本番環境に設定します。
- 共有用URLの `#` 以降には、32バイトの乱数をBase64url（パディングなし）で表した鍵を使います。設定する値は鍵のSHA-256の16進表記です。鍵を変更する場合は、設定を変更してバックエンドを再デプロイします。

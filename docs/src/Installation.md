# Installation

## Installation with Docker

## Installation with Docker (SQLite)

```yaml
version: '3'
services:
  podfetch:
    image: samuel19982/podfetch:latest
    user: ${UID:-1000}:${GID:-1000}
    ports:
      - "80:8000"
    volumes:
      - podfetch-podcasts:/app/podcasts
      - podfetch-db:/app/db
    environment:
      - POLLING_INTERVAL=60
      - DATABASE_URL=sqlite:///app/db/podcast.db

volumes:
    podfetch-podcasts:
    podfetch-db:
```



| Variable         | Description                                          | Default                  |
|------------------|------------------------------------------------------|--------------------------|
| POLLING_INTERVAL | Default interval in minutes to check for new episodes; can be changed under Settings and per podcast | 10080 (7 days) |
| PORT             | The port PodFetch listens on                         | 8000                     |
| SUB_DIRECTORY    | Sub-path when hosting behind a reverse proxy (e.g. `/podfetch`) | _(none)_      |
| DATABASE_URL     | URL of the database                                  | sqlite://./db/podcast.db |
| PODFETCH_FOLDER  | Directory (inside the container) where podcast files are stored | podcasts     |

It is important to change `UID` and `GID` to your user id and group id so that the files are owned by you and not by root.
Docker will create the volumes by default as root and podfetch will not be able to write to them.

### Storing podcasts on a different drive

In most cases you don't need `PODFETCH_FOLDER`. To put podcast files on a different drive (e.g. a separate HDD while the rest of the container stays on an SSD), just bind-mount that drive to the default `/app/podcasts`:

```yaml
volumes:
  - /mnt/hdd/podcasts:/app/podcasts
  - podfetch-db:/app/db
```

If you do want to change the in-container path, set `PODFETCH_FOLDER` and mount the drive at that path. The directory (and any missing parents) will be created on startup.

## Installation with Docker (Postgres)

To use postgres you need to set the following environment variables:

```yaml
- DATABASE_URL=postgres://postgres:postgres@postgres:5432/podfetch
```

## Installation with Docker (MySQL or MariaDB)

PodFetch needs MySQL 8.0.13 or newer, or MariaDB 10.6 or newer, and an empty database that its user may create tables in:

```yaml
services:
  podfetch:
    image: samuel19982/podfetch:latest
    # ports and volumes as above, without podfetch-db
    environment:
      - DATABASE_URL=mysql://podfetch:changeme@mariadb:3306/podfetch
    depends_on:
      mariadb:
        condition: service_healthy
  mariadb:
    image: mariadb:11.4
    environment:
      - MARIADB_DATABASE=podfetch
      - MARIADB_USER=podfetch
      - MARIADB_PASSWORD=changeme
      - MARIADB_RANDOM_ROOT_PASSWORD=yes
    volumes:
      - podfetch-mariadb:/var/lib/mysql
    healthcheck:
      test: ["CMD", "healthcheck.sh", "--connect", "--innodb_initialized"]
      interval: 5s
      retries: 20

volumes:
  podfetch-mariadb:
```

- The URL starts with `mysql://` for MariaDB as well. Special characters in the password have to be percent-encoded (`@` is `%40`).
- The connection is not encrypted by default. For a server that is not on the same machine or in the same Docker network, give its CA certificate: `mysql://…/podfetch?ssl_ca=/path/in/the/container/ca.pem`. The connection is then encrypted, and the certificate has to be valid for the host name.
- `DB_CONNECTIONS` sets the number of connections, as for Postgres.
- There is no way to move an existing SQLite or Postgres database to MySQL.
- To build PodFetch yourself, install the MariaDB client library with its headers (`libmariadb-dev` on Debian, `mariadb-connector-c` with Homebrew), or leave MySQL out with `cargo build --release --no-default-features --features sqlite,postgresql`. On Windows, vcpkg builds the library (PowerShell; open a new terminal afterwards):

  ```powershell
  git clone https://github.com/microsoft/vcpkg $HOME\vcpkg
  & $HOME\vcpkg\bootstrap-vcpkg.bat
  & $HOME\vcpkg\vcpkg.exe install libmariadb --triplet x64-windows-static-md
  setx VCPKG_ROOT $HOME\vcpkg
  setx MYSQLCLIENT_VERSION 3.4
  ```


## Installation without Docker

### Requirements
- Download the latest release from the [release page](https://github.com/SamTV12345/PodFetch/releases)
- Create a shell script that sets the above environment variables and starts the podfetch binary
- Make the shell script executable
- Run the shell script

### Terraform

For terraform have a look at the setup directory.
There you will find everything needed to start with your infrastructure as code.